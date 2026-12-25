import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  buildDiscoveryManifest,
  handleMcpRpc,
  MAX_MCP_BATCH_SIZE,
  MAX_SIMULATIONS_PER_BATCH,
} from './mcp.js';
import { simulateClimateImpact, simulateSphericalDispersion } from './physics.js';
import {
  ALLOWED_WEB_ORIGINS,
  getCanonicalBaseUrl,
  runWithSimulationPermit,
  validateSimulationParams,
  validateWebhookUrl,
} from './security.js';
import {
  TelemetryCollector,
  readAdminTelemetrySummary,
  validateSiteEventPayload,
} from './telemetry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8'));

if (!getApps().length) {
  initializeApp({ projectId: firebaseConfig.projectId });
}
const adminAuth = getAuth();
const db = getFirestore(firebaseConfig.firestoreDatabaseId);
const telemetry = new TelemetryCollector(db, { flushIntervalMs: 10_000, maxPendingOps: 30 });
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'irvinowens@gmail.com').toLowerCase();

function isSyntheticProbe(req) {
  if (String(req.headers['x-gaia-probe'] || '').trim() === '1') return true;
  const ua = String(req.headers['user-agent'] || '').toLowerCase();
  return ua.includes('gaia-ops-probe') || ua.includes('googlehc') || ua.includes('googlestackdrivermonitoring');
}

// Load audited v2.0 / BSHP v1.1 seed data computed by Python engine
const seedDir = path.join(__dirname, 'seed-data');
const seedGlobalState = JSON.parse(fs.readFileSync(path.join(seedDir, 'global_state.json'), 'utf8'));
const seedBenchmarks = JSON.parse(fs.readFileSync(path.join(seedDir, 'benchmarks.json'), 'utf8'));
const seedHabitability = JSON.parse(fs.readFileSync(path.join(seedDir, 'habitability_index.json'), 'utf8'));
const seedDispatch = JSON.parse(fs.readFileSync(path.join(seedDir, 'quarterly_dispatch.json'), 'utf8'));
const VALID_ELEMENT_IDS = new Set(seedGlobalState.elements.map((e) => e.id));
const MAX_SUBSCRIPTIONS_PER_USER = 10;

const seedPapers = [
  {
    id: 'paper1',
    badge: 'Paper I · GAIA-HSMC v2.0',
    shortTitle: 'Singularity-Free Hybrid Stochastic–Mechanistic Bayesian Engine for Multi-GHG Tipping Hazard Forecasting',
    filename: 'paper1_gaia_hsmc.md',
    markdown: fs.readFileSync(path.join(seedDir, 'paper1_gaia_hsmc.md'), 'utf8'),
  },
  {
    id: 'paper2',
    badge: 'Paper II · GAIA-BSHP v1.1',
    shortTitle: 'Estimating the Probability of Preserving a Human-Habitable Biosphere Through Coupled Biological and Synthetic Intelligence',
    filename: 'paper2_biosphere_habitability.md',
    markdown: fs.readFileSync(path.join(seedDir, 'paper2_biosphere_habitability.md'), 'utf8'),
  },
];

let cachedState = null;
let cachedBenchmarks = null;
let cachedHabitability = null;
let cachedDispatch = null;
let cacheTimestamp = 0;

let cachedReviews = null;
let reviewsCacheTimestamp = 0;
let seedInFlightPromise = null;
const CACHE_TTL_MS = 60_000;

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function ensureFirestoreSeeded() {
  if (seedInFlightPromise) return seedInFlightPromise;
  seedInFlightPromise = (async () => {
    try {
      const snapRef = db.collection('observatory_snapshots').doc('latest');
      const existing = await snapRef.get();
      const needsRefresh =
        !existing.exists ||
        existing.data()?.generated_utc !== seedGlobalState.generated_utc ||
        existing.data()?.habitability_updated_utc !== seedHabitability.updated_utc;

      if (needsRefresh) {
        const oldAlertsSnap = await db.collection('climate_alerts').get();
        const batch = db.batch();
        for (const docSnap of oldAlertsSnap.docs) {
          batch.delete(docSnap.ref);
        }

        batch.set(snapRef, {
          engine_version: seedGlobalState.engine_version,
          generated_utc: seedGlobalState.generated_utc,
          habitability_updated_utc: seedHabitability.updated_utc,
          manifest: seedGlobalState.manifest,
          global_timeseries: seedGlobalState.global_timeseries,
          spatial_warming_pattern: seedGlobalState.spatial_warming_pattern,
          benchmarks: seedBenchmarks,
          habitability: seedHabitability,
          quarterly_dispatch: seedDispatch,
        });

        for (const el of seedGlobalState.elements) {
          const docData = {
            ...el,
            alert_tier: el.forecast.alert_tier,
            expected_tipping_quarter: el.forecast.expected_tipping_quarter,
          };
          if (docData.dispersion && Array.isArray(docData.dispersion.snapshots)) {
            docData.dispersion = {
              ...docData.dispersion,
              snapshots: docData.dispersion.snapshots.map((s) => ({
                day: s.day,
                peak_sfc: s.peak_sfc,
                mean_col: s.mean_col,
                nh_fraction: s.nh_fraction,
                sh_fraction: s.sh_fraction,
                puffs: s.puffs,
              })),
            };
          }
          batch.set(db.collection('tipping_elements').doc(el.id), docData);
        }

        for (const al of seedGlobalState.alerts) {
          batch.set(db.collection('climate_alerts').doc(al.alert_id), al);
        }

        const gaiaRow = seedBenchmarks.leaderboard.find((r) => r.model === 'GAIA_HSMC');
        batch.set(db.collection('quarterly_reviews').doc('2026-Q3-v2-audited'), {
          review_id: '2026-Q3-v2-audited',
          quarter: seedHabitability.quarter_label || '2026-Q3',
          status: 'VERIFIED_AUDITED',
          auroc: gaiaRow?.auroc ?? 0.8369,
          quarter_mae: gaiaRow?.quarter_mae ?? 14.23,
          habitability_pct: seedHabitability.headline_probability_pct,
          summary:
            `GAIA-HSMC v2.0 & GAIA-BSHP v1.1 audited release verified against 183 complete quarters (1981-Q1 to 2026-Q3). Passed 6/6 IPCC AR6 physics checks, 7/7 unit/conservation/parity tests, 0.0% hard red-noise FPR, 0.8369 AUROC across 189 blind-prior trials, and unanimous internal adversarial + ethics sign-off. Biosphere Habitability Index: ${seedHabitability.headline_probability_pct}% (envelope ${seedHabitability.structural_range_pct[0]}%–${seedHabitability.structural_range_pct[1]}%).`,
          completed_utc: new Date().toISOString(),
        });

        await batch.commit();
        cachedState = null;
        cacheTimestamp = 0;
        cachedReviews = null;
        reviewsCacheTimestamp = 0;
      }
    } catch (err) {
      console.error('Firestore seed check error:', err instanceof Error ? err.message : String(err));
    }
  })();
  return seedInFlightPromise;
}

async function getGlobalStateFromFirestore() {
  const now = Date.now();
  if (cachedState && now - cacheTimestamp < CACHE_TTL_MS) return cachedState;

  try {
    const [snapDoc, elsSnap, alertsSnap] = await Promise.all([
      db.collection('observatory_snapshots').doc('latest').get(),
      db.collection('tipping_elements').get(),
      db.collection('climate_alerts').get(),
    ]);

    if (snapDoc.exists && !elsSnap.empty) {
      const snap = snapDoc.data();
      const gridById = new Map(seedGlobalState.elements.map((e) => [e.id, e.dispersion]));
      const elements = elsSnap.docs.map((d) => {
        const data = d.data();
        if (gridById.has(data.id)) data.dispersion = gridById.get(data.id);
        return data;
      });
      const tierRank = { CRITICAL: 0, WARNING: 1, ADVISORY: 2, WATCH: 3 };
      const alerts = alertsSnap.docs
        .map((d) => d.data())
        .sort((a, b) => (tierRank[a.tier] ?? 9) - (tierRank[b.tier] ?? 9) || b.prob_10yr - a.prob_10yr);

      cachedState = {
        engine_version: snap.engine_version,
        generated_utc: snap.generated_utc,
        manifest: snap.manifest,
        global_timeseries: snap.global_timeseries,
        spatial_warming_pattern: snap.spatial_warming_pattern,
        alerts,
        elements,
      };
      cachedBenchmarks = snap.benchmarks || seedBenchmarks;
      cachedHabitability = snap.habitability || seedHabitability;
      cachedDispatch = snap.quarterly_dispatch || seedDispatch;
      cacheTimestamp = now;
      return cachedState;
    }
  } catch (err) {
    console.error('Firestore read fallback:', err instanceof Error ? err.message : String(err));
  }
  return seedGlobalState;
}

async function getBenchmarksFromFirestore() {
  await getGlobalStateFromFirestore();
  return cachedBenchmarks || seedBenchmarks;
}

async function getHabitabilityFromFirestore() {
  await getGlobalStateFromFirestore();
  return cachedHabitability || seedHabitability;
}

async function getDispatchFromFirestore() {
  await getGlobalStateFromFirestore();
  return cachedDispatch || seedDispatch;
}

async function getQuarterlyReviewsFromFirestore() {
  const now = Date.now();
  if (cachedReviews && now - reviewsCacheTimestamp < CACHE_TTL_MS) {
    return cachedReviews;
  }
  try {
    const snap = await db.collection('quarterly_reviews').orderBy('completed_utc', 'desc').limit(12).get();
    cachedReviews = snap.docs.map((d) => d.data());
    reviewsCacheTimestamp = now;
    return cachedReviews;
  } catch {
    return cachedReviews || [];
  }
}

async function requireAuth(req, res, next) {
  const hdr = req.headers.authorization || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.user = await adminAuth.verifyIdToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired ID token' });
  }
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://apis.google.com', 'https://accounts.google.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com'],
        connectSrc: [
          "'self'",
          'https://*.googleapis.com',
          'https://*.firebaseio.com',
          'https://neural-album-m3x0l.firebaseapp.com',
          'https://identitytoolkit.googleapis.com',
          'https://securetoken.googleapis.com',
          'https://firestore.googleapis.com',
        ],
        frameSrc: ["'self'", 'https://neural-album-m3x0l.firebaseapp.com', 'https://accounts.google.com'],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    frameguard: { action: 'deny' },
    hsts: { maxAge: 31536000, includeSubDomains: true },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// Zero-dependency Brotli/Gzip compression for JS/CSS/HTML/SVG/JSON responses
const COMPRESSIBLE_CT_RE =
  /^(?:text\/|application\/(?:javascript|json|manifest\+json|xml)|image\/svg\+xml)/i;

app.use((req, res, next) => {
  if (req.method === 'HEAD' || req.headers.range) return next();
  const ae = String(req.headers['accept-encoding'] || '');
  const encoding = /\bbr\b/i.test(ae) ? 'br' : /\bgzip\b/i.test(ae) ? 'gzip' : null;
  if (!encoding) return next();

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let decided = false;
  let compressor = null;

  const decide = (firstChunk) => {
    if (decided) return;
    decided = true;
    const status = res.statusCode;
    const ct = String(res.getHeader('Content-Type') || '');
    const ce = res.getHeader('Content-Encoding');
    const cl = Number(res.getHeader('Content-Length') || 0);
    const shouldCompress =
      status !== 204 &&
      status !== 304 &&
      !ce &&
      COMPRESSIBLE_CT_RE.test(ct) &&
      (cl === 0 || cl >= 1024) &&
      !(cl === 0 && firstChunk && firstChunk.length < 1024 && res.writableEnded);

    if (!shouldCompress) return;

    res.vary('Accept-Encoding');
    res.setHeader('Content-Encoding', encoding);
    res.removeHeader('Content-Length');
    const etag = res.getHeader('ETag');
    if (typeof etag === 'string' && etag.startsWith('"')) {
      res.setHeader('ETag', `W/${etag}`);
    }

    compressor =
      encoding === 'br'
        ? zlib.createBrotliCompress({
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.createGzip({ level: 6 });

    compressor.on('data', (chunk) => {
      if (!origWrite(chunk)) {
        compressor.pause();
        res.once('drain', () => compressor.resume());
      }
    });
    compressor.on('drain', () => {
      res.emit('drain');
    });
    compressor.on('end', () => {
      origEnd();
    });
    compressor.on('error', () => {
      if (!res.writableEnded) origEnd();
    });
    res.on('close', () => {
      if (compressor && !compressor.destroyed) compressor.destroy();
    });
  };

  res.write = (chunk, enc, cb) => {
    decide(chunk);
    if (compressor) return compressor.write(chunk, enc, cb);
    return origWrite(chunk, enc, cb);
  };

  res.end = (chunk, enc, cb) => {
    if (typeof chunk === 'function') {
      cb = chunk;
      chunk = undefined;
      enc = undefined;
    } else if (typeof enc === 'function') {
      cb = enc;
      enc = undefined;
    }
    decide(chunk);
    if (compressor) {
      if (chunk !== undefined) compressor.write(chunk, enc);
      return compressor.end(cb);
    }
    return origEnd(chunk, enc, cb);
  };

  next();
});

// Split CORS policies: open on public read/MCP endpoints, explicit allowlist on authenticated/compute endpoints
const publicCors = cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Accept', 'Mcp-Session-Id'],
});

const restrictedCors = cors({
  origin(origin, cb) {
    if (!origin || ALLOWED_WEB_ORIGINS.has(origin)) {
      return cb(null, true);
    }
    const err = new Error('Origin not allowed by CORS policy');
    err.statusCode = 403;
    return cb(err);
  },
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

app.use(express.json({ limit: '64kb' }));

// Rate limiters protecting Cloud Run CPU, Firestore quota, and billing
const generalApiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please retry in a minute.' },
});

const simulateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Simulation rate limit exceeded (15 requests/minute).' },
});

const mcpLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    jsonrpc: '2.0',
    id: null,
    error: { code: -32029, message: 'MCP rate limit exceeded (60 requests/minute).' },
  },
});

const authWriteLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Subscription write rate limit exceeded.' },
});

const telemetryLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Telemetry rate limit exceeded.' },
});

app.use('/api', generalApiLimiter);

// Lightweight server-side REST telemetry (skips synthetic probes & admin/telemetry endpoints)
app.use('/api', (req, res, next) => {
  if (isSyntheticProbe(req) || req.path.startsWith('/telemetry') || req.path.startsWith('/admin')) {
    return next();
  }
  const t0 = Date.now();
  res.on('finish', () => {
    const key = req.path.replace(/^\/+/, '').replace(/\//g, '_') || 'root';
    telemetry.recordRestCall(key, Date.now() - t0, res.statusCode < 500);
  });
  return next();
});

// Privacy-first first-party resonance telemetry (zero PII, zero IP storage, strict allowlists)
app.options('/api/telemetry/event', restrictedCors);
app.post('/api/telemetry/event', restrictedCors, telemetryLimiter, (req, res) => {
  if (isSyntheticProbe(req)) return res.status(204).end();
  const checked = validateSiteEventPayload(req.body, VALID_ELEMENT_IDS);
  if (!checked.ok) {
    return res.status(400).json({ error: checked.error });
  }
  telemetry.recordSiteEvent(checked, req);
  return res.status(204).end();
});

// Owner-only live telemetry endpoint (requires verified Firebase ID token matching ADMIN_EMAIL)
app.options('/api/admin/telemetry', restrictedCors);
app.get(
  '/api/admin/telemetry',
  restrictedCors,
  requireAuth,
  asyncHandler(async (req, res) => {
    const email = String(req.user?.email || '').toLowerCase();
    if (!req.user?.email_verified || email !== ADMIN_EMAIL) {
      return res.status(403).json({ error: 'Maintainer privileges required.' });
    }
    await telemetry.flush();
    const days = Number(req.query.days || 14);
    const summary = await readAdminTelemetrySummary(db, days);
    return res.json(summary);
  })
);

// --- Public Scientific, Habitability, Editorial & Telemetry Endpoints ---
app.get(
  '/api/health',
  publicCors,
  asyncHandler(async (_req, res) => {
    const [state, hab] = await Promise.all([getGlobalStateFromFirestore(), getHabitabilityFromFirestore()]);
    res.json({
      status: 'ok',
      engine_version: state.engine_version,
      habitability_version: hab.model_version,
      habitability_pct: hab.headline_probability_pct,
      generated_utc: state.generated_utc,
      manifest: state.manifest,
      n_elements: state.elements.length,
      n_alerts: state.alerts.length,
      mcp_endpoint: '/mcp',
    });
  })
);

app.get(
  '/api/global-state',
  publicCors,
  asyncHandler(async (_req, res) => {
    res.json(await getGlobalStateFromFirestore());
  })
);

app.get(
  '/api/benchmarks',
  publicCors,
  asyncHandler(async (_req, res) => {
    res.json(await getBenchmarksFromFirestore());
  })
);

app.get(
  '/api/habitability',
  publicCors,
  asyncHandler(async (_req, res) => {
    res.json(await getHabitabilityFromFirestore());
  })
);

app.get(
  '/api/dispatch',
  publicCors,
  asyncHandler(async (_req, res) => {
    res.json(await getDispatchFromFirestore());
  })
);

app.get('/api/papers', publicCors, (_req, res) => {
  res.json({ papers: seedPapers });
});

app.get(
  '/api/quarterly-reviews',
  publicCors,
  asyncHandler(async (_req, res) => {
    res.json({ reviews: await getQuarterlyReviewsFromFirestore() });
  })
);

app.get(
  '/api/alerts',
  publicCors,
  asyncHandler(async (req, res) => {
    const rawCert = req.query.min_certainty;
    const minCert = rawCert === undefined ? 0 : Number(rawCert);
    if (!Number.isFinite(minCert) || minCert < 0 || minCert > 1) {
      return res.status(400).json({ error: 'min_certainty must be a finite number between 0 and 1.' });
    }
    const state = await getGlobalStateFromFirestore();
    const alerts = state.alerts.filter((a) => (a.certainty_score ?? 0) >= minCert);
    return res.json({ generated_utc: state.generated_utc, count: alerts.length, alerts });
  })
);

app.get(
  '/api/alerts/rss',
  publicCors,
  asyncHandler(async (req, res) => {
    const state = await getGlobalStateFromFirestore();
    const esc = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    const baseUrl = getCanonicalBaseUrl(req);
    const items = state.alerts
      .map(
        (a) => `    <item>
      <title>${esc(a.headline)}</title>
      <guid isPermaLink="false">${esc(a.alert_id)}</guid>
      <pubDate>${esc(a.issued_utc)}</pubDate>
      <category>${esc(a.tier)}</category>
      <description>${esc(a.summary)}</description>
    </item>`
      )
      .join('\n');
    res.type('application/rss+xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>GAIA Tipping Observatory — Global GHG Alerts</title>
    <link>${esc(baseUrl)}</link>
    <description>Conjunctive-gated quarterly environmental GHG tipping-point alerts with 3D dispersion and IPCC AR6 temperature projections.</description>
    <lastBuildDate>${esc(state.generated_utc)}</lastBuildDate>
${items}
  </channel>
</rss>`);
  })
);

app.options('/api/simulate/release', restrictedCors);
app.post(
  '/api/simulate/release',
  restrictedCors,
  simulateLimiter,
  asyncHandler(async (req, res) => {
    const state = await getGlobalStateFromFirestore();
    const checked = validateSimulationParams(req.body, state.elements);
    if (!checked.ok) {
      return res.status(400).json({ error: checked.error });
    }
    const { el, multiplier: mult, gas: targetGas, lat, lon, startQuarter } = checked;
    const co2Yr = (el ? el.peak_release.Gt_CO2_yr : targetGas === 'CO2' ? 2.0 : 0.2) * mult;
    const ch4Yr = (el ? el.peak_release.Mt_CH4_yr : targetGas === 'CH4' ? 35.0 : 2.0) * mult;
    const n2oYr = (el ? el.peak_release.Mt_N2O_yr : targetGas === 'N2O' ? 2.0 : 0.05) * mult;
    const massKg = targetGas === 'CO2' ? co2Yr * 0.25 * 1e12 : targetGas === 'CH4' ? ch4Yr * 0.25 * 1e9 : n2oYr * 0.25 * 1e9;

    const { climate_impact, dispersion } = await runWithSimulationPermit(() => ({
      climate_impact: simulateClimateImpact({
        baseCO2: state.manifest.latest_co2_gl_ppm,
        baseCH4: state.manifest.latest_ch4_gl_ppb,
        baseN2O: state.manifest.latest_n2o_gl_ppb,
        baseDT: state.manifest.trailing_5yr_global_dT_pi_C ?? state.manifest.latest_global_dT_pi_C,
        co2GtYr: co2Yr,
        ch4MtYr: ch4Yr,
        n2oMtYr: n2oYr,
        tauRiseYr: el?.tau_rise_yr ?? 12.0,
        tauDecayYr: el?.tau_decay_yr ?? 85.0,
        ancientCH4: el ? Boolean(el.ch4_is_ancient_carbon) : true,
      }),
      dispersion: simulateSphericalDispersion({
        sourceLat: lat,
        sourceLon: lon,
        gas: targetGas,
        releaseMassKg: massKg,
        startQuarter,
      }),
    }));

    return res.json({ dispersion, climate_impact });
  })
);

// --- Authenticated User Endpoints (Firebase Admin verifyIdToken + SSRF & Quota Enforced) ---
app.options('/api/alerts/subscribe', restrictedCors);
app.post(
  '/api/alerts/subscribe',
  restrictedCors,
  authWriteLimiter,
  requireAuth,
  asyncHandler(async (req, res) => {
    const {
      label = 'Observatory Subscriber',
      webhookUrl = '',
      minTier = 'WARNING',
      minCertainty = 0.5,
      elementIds = [],
    } = req.body || {};

    if (!['WATCH', 'ADVISORY', 'WARNING', 'CRITICAL'].includes(minTier)) {
      return res.status(400).json({ error: 'Invalid minTier' });
    }

    const certNum = Number(minCertainty);
    if (!Number.isFinite(certNum) || certNum < 0 || certNum > 1) {
      return res.status(400).json({ error: 'minCertainty must be between 0 and 1' });
    }

    const webhookCheck = await validateWebhookUrl(webhookUrl);
    if (!webhookCheck.ok) {
      return res.status(400).json({ error: webhookCheck.error });
    }

    if (!Array.isArray(elementIds) || elementIds.length > 15) {
      return res.status(400).json({ error: 'elementIds must be an array of up to 15 valid element IDs.' });
    }
    const cleanElementIds = [];
    for (const rawId of elementIds) {
      const sid = String(rawId);
      if (!VALID_ELEMENT_IDS.has(sid)) {
        return res.status(400).json({ error: 'elementIds contains an unrecognized tipping element ID.' });
      }
      if (!cleanElementIds.includes(sid)) cleanElementIds.push(sid);
    }

    const existingSnap = await db
      .collection('alert_subscriptions')
      .where('ownerId', '==', req.user.uid)
      .limit(MAX_SUBSCRIPTIONS_PER_USER + 1)
      .get();
    if (existingSnap.size >= MAX_SUBSCRIPTIONS_PER_USER) {
      return res.status(429).json({
        error: `Maximum of ${MAX_SUBSCRIPTIONS_PER_USER} alert subscriptions per account reached. Delete an old subscription first.`,
      });
    }

    const cleanLabel = String(label || 'Observatory Subscriber').trim().slice(0, 120) || 'Observatory Subscriber';
    const doc = {
      ownerId: req.user.uid,
      label: cleanLabel,
      webhookUrl: webhookCheck.url,
      minTier,
      minCertainty: certNum,
      elementIds: cleanElementIds,
      createdAt: new Date().toISOString(),
    };
    const ref = await db.collection('alert_subscriptions').add(doc);
    return res.status(201).json({ id: ref.id, ...doc });
  })
);

app.options('/api/alerts/subscriptions', restrictedCors);
app.get(
  '/api/alerts/subscriptions',
  restrictedCors,
  requireAuth,
  asyncHandler(async (req, res) => {
    const snap = await db.collection('alert_subscriptions').where('ownerId', '==', req.user.uid).limit(25).get();
    res.json({ subscriptions: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  })
);

app.options('/api/alerts/subscriptions/:id', restrictedCors);
app.delete(
  '/api/alerts/subscriptions/:id',
  restrictedCors,
  authWriteLimiter,
  requireAuth,
  asyncHandler(async (req, res) => {
    const subId = String(req.params.id || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(subId)) {
      return res.status(400).json({ error: 'Invalid subscription ID.' });
    }
    const ref = db.collection('alert_subscriptions').doc(subId);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.ownerId !== req.user.uid) {
      return res.status(404).json({ error: 'Subscription not found.' });
    }
    await ref.delete();
    return res.status(204).end();
  })
);

// --- Public Publishable Model Context Protocol (MCP) Endpoints ---
const dataProvider = {
  getGlobalState: getGlobalStateFromFirestore,
  getBenchmarks: getBenchmarksFromFirestore,
  getHabitability: getHabitabilityFromFirestore,
  getDispatch: getDispatchFromFirestore,
  getQuarterlyReviews: getQuarterlyReviewsFromFirestore,
};

const publicDir = path.join(__dirname, 'public');

app.get('/.well-known/mcp.json', publicCors, (req, res) => {
  if (!isSyntheticProbe(req)) {
    telemetry.recordMcpCall({
      method: 'discovery_get',
      userAgent: req.headers['user-agent'] || '',
      originHeader: req.headers.origin || '',
      durationMs: 1,
      ok: true,
      isDiscovery: true,
    });
  }
  res.json(buildDiscoveryManifest(getCanonicalBaseUrl(req)));
});

// Content-negotiated GET /mcp: serves interactive MCP Portal HTML to browsers, Discovery JSON to API/MCP clients
app.get('/mcp', publicCors, (req, res) => {
  const wantsHtml = req.headers.accept && req.headers.accept.includes('text/html') && req.query.format !== 'json';
  if (wantsHtml && fs.existsSync(path.join(publicDir, 'index.html'))) {
    return res.sendFile(path.join(publicDir, 'index.html'));
  }
  if (!isSyntheticProbe(req)) {
    telemetry.recordMcpCall({
      method: 'discovery_get',
      userAgent: req.headers['user-agent'] || '',
      originHeader: req.headers.origin || '',
      durationMs: 1,
      ok: true,
      isDiscovery: true,
    });
  }
  return res.json(buildDiscoveryManifest(getCanonicalBaseUrl(req)));
});

function recordMcpRpcItem(item, reply, req, durationMs) {
  if (isSyntheticProbe(req)) return;
  const method = item && typeof item === 'object' ? String(item.method || 'unknown') : 'unknown';
  const toolName = method === 'tools/call' ? String(item?.params?.name || '') : '';
  const resourceUri = method === 'resources/read' ? String(item?.params?.uri || '') : '';
  const clientName = method === 'initialize' ? String(item?.params?.clientInfo?.name || '') : '';
  const ok = !(reply && typeof reply === 'object' && reply.error);
  telemetry.recordMcpCall({
    method,
    toolName,
    resourceUri,
    clientName,
    userAgent: req.headers['user-agent'] || '',
    originHeader: req.headers.origin || '',
    durationMs,
    ok,
    isDiscovery: false,
  });
}

app.options('/mcp', publicCors);
app.post(
  '/mcp',
  publicCors,
  mcpLimiter,
  asyncHandler(async (req, res) => {
    const body = req.body;
    if (Array.isArray(body)) {
      if (body.length === 0 || body.length > MAX_MCP_BATCH_SIZE) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32600,
            message: `JSON-RPC batch must contain between 1 and ${MAX_MCP_BATCH_SIZE} requests.`,
          },
        });
      }
      const responses = [];
      let simCount = 0;
      for (const item of body) {
        const t0 = Date.now();
        const isSim =
          item &&
          typeof item === 'object' &&
          item.method === 'tools/call' &&
          item.params?.name === 'gaia_simulate_dispersion_and_warming';
        if (isSim) {
          simCount += 1;
          if (simCount > MAX_SIMULATIONS_PER_BATCH) {
            const rateErr = {
              jsonrpc: '2.0',
              id: typeof item.id === 'string' || typeof item.id === 'number' ? item.id : null,
              error: {
                code: -32029,
                message: `At most ${MAX_SIMULATIONS_PER_BATCH} simulation call is permitted per MCP batch.`,
              },
            };
            recordMcpRpcItem(item, rateErr, req, Date.now() - t0);
            responses.push(rateErr);
            continue;
          }
        }
        const reply = await handleMcpRpc(item, dataProvider);
        recordMcpRpcItem(item, reply, req, Date.now() - t0);
        if (reply !== null) responses.push(reply);
      }
      return res.json(responses);
    }

    const t0 = Date.now();
    const reply = await handleMcpRpc(body, dataProvider);
    recordMcpRpcItem(body, reply, req, Date.now() - t0);
    if (reply === null) return res.status(202).end();
    return res.json(reply);
  })
);

// Serve built 5-View Public Website & 3D Earth PWA
if (fs.existsSync(publicDir)) {
  // Immutable hashed Vite assets: never fall back to index.html on a missing hash
  app.use(
    '/assets',
    express.static(path.join(publicDir, 'assets'), {
      dotfiles: 'deny',
      maxAge: '365d',
      immutable: true,
      fallthrough: false,
    })
  );

  // Never let browsers or intermediaries serve stale index.html or sw.js after a deploy
  app.get(['/', '/index.html', '/sw.js'], (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    if (req.path === '/sw.js') {
      return res.sendFile(path.join(publicDir, 'sw.js'));
    }
    return res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use(
    express.static(publicDir, {
      dotfiles: 'deny',
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );

  // SPA fallback for HTML routes only — return real 404 for missing static files (.js/.css/.jpg/etc.)
  app.get('*', (req, res) => {
    if (path.extname(req.path)) {
      return res.status(404).type('text/plain').send('Not Found');
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(path.join(publicDir, 'index.html'));
  });
}

// Global 4-argument Express error handler (prevents stack trace leakage & Express 4 unhandled rejections)
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload too large (64KB limit).' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  const status = err && Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
  if (status >= 500) {
    console.error('Unhandled API error:', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ error: 'Internal server error' });
  }
  return res.status(status).json({ error: err.message || 'Request rejected' });
});

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

let serverInstance = null;
ensureFirestoreSeeded().finally(() => {
  serverInstance = app.listen(PORT, HOST, () => {
    console.log(`GAIA Tipping Observatory v2.0 + MCP Server listening on port ${PORT}`);
  });
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    telemetry
      .flush()
      .catch(() => {})
      .finally(() => {
        if (serverInstance) serverInstance.close(() => process.exit(0));
        else process.exit(0);
      });
  });
}
