/**
 * GAIA Tipping Observatory — Privacy-First Site & MCP Telemetry Aggregator
 *
 * Design principles:
 *   - ZERO PII: never stores IP addresses, cookies, user IDs, raw User-Agents, or full URLs.
 *   - Strict cardinality bounds: every event type, route, element ID, paper ID, tool name,
 *     and client family is validated against an explicit allowlist or bounded key sanitizer.
 *   - Coalesced atomic Firestore writes: buffers increments in memory and flushes to
 *     `telemetry_daily/{YYYY-MM-DD}` and `telemetry_hourly/{YYYY-MM-DD-HH}` via
 *     FieldValue.increment() so multiple Cloud Run instances merge cleanly at negligible cost.
 */

import { FieldValue } from 'firebase-admin/firestore';

export const ALLOWED_ROUTES = new Set(['dispatch', 'globe', 'papers', 'mcp', 'sensors']);
export const ALLOWED_PAPERS = new Set(['paper1', 'paper2']);
export const ALLOWED_PAPER_ACTIONS = new Set(['print_pdf', 'github_critique', 'lean_proofs']);
export const ALLOWED_REGIMES = new Set(['pessimistic', 'central', 'optimistic']);
export const ALLOWED_GASES = new Set(['CO2', 'CH4', 'N2O', 'alert_launch']);
export const ALLOWED_MCP_PORTAL_ACTIONS = new Set([
  'copy_claude',
  'copy_cursor',
  'copy_curl',
  'copy_python',
  'run_tool',
  'read_resource',
]);
export const ALLOWED_MCP_METHODS = new Set([
  'initialize',
  'notifications/initialized',
  'ping',
  'tools/list',
  'tools/call',
  'resources/list',
  'resources/read',
  'prompts/list',
  'prompts/get',
  'discovery_get',
]);
export const ALLOWED_MCP_TOOLS = new Set([
  'gaia_get_habitability_index',
  'gaia_get_global_overview',
  'gaia_get_tipping_forecast',
  'gaia_get_high_certainty_alerts',
  'gaia_simulate_dispersion_and_warming',
  'gaia_get_model_benchmarks',
  'gaia_get_quarterly_review_log',
]);

const OWN_DOMAINS = new Set([
  'gaiatippingobservatory.com',
  'www.gaiatippingobservatory.com',
  'gaiatippingobservatory.org',
  'www.gaiatippingobservatory.org',
]);

const KNOWN_KEY_SAFE_RE = /[^a-z0-9_]/g;

export function sanitizeFieldKey(raw, maxLen = 48) {
  const s = String(raw ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_.-]/g, '_')
    .replace(/\./g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, maxLen);
  return s || 'unknown';
}

export function classifyDevice(userAgent = '') {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return 'unknown';
  if (/ipad|tablet|playbook|silk/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) {
    return 'tablet';
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

export function classifyReferrerDomain(rawRef = '') {
  const s = String(rawRef || '').trim();
  if (!s) return 'direct';
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    const host = (u.hostname || '').toLowerCase().replace(/^www\./, '');
    if (!host) return 'direct';
    if (OWN_DOMAINS.has(host) || OWN_DOMAINS.has(`www.${host}`) || host.endsWith('.run.app')) {
      return 'internal';
    }
    if (!/^[a-z0-9.-]{2,64}$/.test(host) || !host.includes('.')) {
      return 'other';
    }
    // Keep dots replaced by underscores for Firestore nested map field safety
    return host.slice(0, 48);
  } catch {
    return 'direct';
  }
}

export function classifyMcpClient(clientName = '', userAgent = '', originHeader = '') {
  const cn = String(clientName || '').toLowerCase();
  const ua = String(userAgent || '').toLowerCase();
  const combined = `${cn} ${ua}`;

  if (/claude|anthropic/.test(combined)) return 'claude';
  if (/openai|chatgpt|gpt/.test(combined)) return 'openai';
  if (/cursor/.test(combined)) return 'cursor';
  if (/antigravity|gemini|google-ai/.test(combined)) return 'antigravity_gemini';
  if (/windsurf|codeium|cline|continue|vscode|copilot/.test(combined)) return 'ide_agent';
  if (/python|httpx|aiohttp|requests|urllib|mcp-sdk|modelcontextprotocol/.test(combined)) return 'python_sdk';
  if (/curl|httpie|wget|node|undici|axios|go-http/.test(combined)) return 'cli_http';
  if (originHeader && /gaiatippingobservatory\.(com|org)/.test(String(originHeader).toLowerCase())) {
    return 'web_portal';
  }
  if (/mozilla\/5\.0/.test(ua)) return 'browser';
  return 'other';
}

export function validateSiteEventPayload(body, validElementIds) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid telemetry payload.' };
  }
  const event = String(body.event || '').trim();
  const target = String(body.target || '').trim();
  const detail = String(body.detail || '').trim();
  const referrer = String(body.referrer || '').slice(0, 256);

  if (event === 'page_view') {
    if (!ALLOWED_ROUTES.has(target)) return { ok: false, error: 'Invalid route.' };
    return { ok: true, event, target, detail: '', referrer };
  }
  if (event === 'element_inspect') {
    if (!validElementIds.has(target)) return { ok: false, error: 'Invalid element.' };
    return { ok: true, event, target, detail: '', referrer: '' };
  }
  if (event === 'simulation_run') {
    const cleanTarget = validElementIds.has(target) ? target : 'custom';
    const cleanDetail = ALLOWED_GASES.has(detail) ? detail : 'CO2';
    return { ok: true, event, target: cleanTarget, detail: cleanDetail, referrer: '' };
  }
  if (event === 'paper_view') {
    if (!ALLOWED_PAPERS.has(target)) return { ok: false, error: 'Invalid paper.' };
    return { ok: true, event, target, detail: '', referrer: '' };
  }
  if (event === 'paper_action') {
    if (!ALLOWED_PAPER_ACTIONS.has(target)) return { ok: false, error: 'Invalid paper action.' };
    const cleanDetail = ALLOWED_PAPERS.has(detail) ? detail : 'paper1';
    return { ok: true, event, target, detail: cleanDetail, referrer: '' };
  }
  if (event === 'mcp_portal_action') {
    if (!ALLOWED_MCP_PORTAL_ACTIONS.has(target)) return { ok: false, error: 'Invalid MCP portal action.' };
    const cleanDetail = detail ? sanitizeFieldKey(detail, 40) : '';
    return { ok: true, event, target, detail: cleanDetail, referrer: '' };
  }
  if (event === 'regime_switch') {
    if (!ALLOWED_REGIMES.has(target)) return { ok: false, error: 'Invalid regime.' };
    return { ok: true, event, target, detail: '', referrer: '' };
  }
  return { ok: false, error: 'Unsupported event type.' };
}

function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

function utcHourKey(date = new Date()) {
  return date.toISOString().slice(0, 13).replace('T', '-'); // YYYY-MM-DD-HH
}

export class TelemetryCollector {
  constructor(db, { flushIntervalMs = 10_000, maxPendingOps = 40 } = {}) {
    this.db = db;
    this.maxPendingOps = maxPendingOps;
    this.pendingDaily = new Map();
    this.pendingHourly = new Map();
    this.pendingCount = 0;
    this.metaWritten = false;
    this.flushing = false;

    if (flushIntervalMs > 0) {
      this.timer = setInterval(() => {
        this.flush().catch(() => {});
      }, flushIntervalMs);
      if (typeof this.timer.unref === 'function') this.timer.unref();
    }
  }

  _bump(map, bucketKey, fieldPath, delta = 1) {
    if (!Number.isFinite(delta) || delta === 0) return;
    let bucket = map.get(bucketKey);
    if (!bucket) {
      bucket = new Map();
      map.set(bucketKey, bucket);
    }
    bucket.set(fieldPath, (bucket.get(fieldPath) || 0) + delta);
  }

  _bumpBoth(fieldPath, delta = 1, now = new Date()) {
    this._bump(this.pendingDaily, utcDayKey(now), fieldPath, delta);
    this._bump(this.pendingHourly, utcHourKey(now), fieldPath, delta);
    this.pendingCount += 1;
    if (this.pendingCount >= this.maxPendingOps) {
      this.flush().catch(() => {});
    }
  }

  recordSiteEvent(cleanEvent, req) {
    const now = new Date();
    const device = classifyDevice(req?.headers?.['user-agent'] || '');
    const { event, target, detail, referrer } = cleanEvent;

    if (event === 'page_view') {
      this._bumpBoth('site_views', 1, now);
      this._bumpBoth(`routes.${target}`, 1, now);
      this._bumpBoth(`devices.${device}`, 1, now);
      const refDom = classifyReferrerDomain(referrer || req?.headers?.referer || '');
      if (refDom && refDom !== 'internal') {
        const refKey = refDom.replace(/\./g, '__');
        this._bump(this.pendingDaily, utcDayKey(now), `referrers.${refKey}`, 1);
      }
    } else if (event === 'element_inspect') {
      this._bumpBoth('element_inspects_total', 1, now);
      this._bump(this.pendingDaily, utcDayKey(now), `elements.${target}`, 1);
    } else if (event === 'simulation_run') {
      this._bumpBoth('simulations_total', 1, now);
      this._bump(this.pendingDaily, utcDayKey(now), `simulations_by_element.${target}`, 1);
      this._bump(this.pendingDaily, utcDayKey(now), `simulations_by_gas.${detail}`, 1);
    } else if (event === 'paper_view') {
      this._bump(this.pendingDaily, utcDayKey(now), `papers.${target}`, 1);
    } else if (event === 'paper_action') {
      this._bump(this.pendingDaily, utcDayKey(now), `paper_actions.${target}`, 1);
      if (detail) {
        this._bump(this.pendingDaily, utcDayKey(now), `paper_actions_by_doc.${detail}__${target}`, 1);
      }
    } else if (event === 'mcp_portal_action') {
      this._bump(this.pendingDaily, utcDayKey(now), `mcp_portal_actions.${target}`, 1);
    } else if (event === 'regime_switch') {
      this._bump(this.pendingDaily, utcDayKey(now), `regimes.${target}`, 1);
    }
  }

  recordMcpCall({
    method = 'unknown',
    toolName = '',
    resourceUri = '',
    clientName = '',
    userAgent = '',
    originHeader = '',
    durationMs = 0,
    ok = true,
    isDiscovery = false,
  }) {
    const now = new Date();
    const safeMethod = ALLOWED_MCP_METHODS.has(method)
      ? method.replace(/[^a-z0-9_]/gi, '_')
      : 'other';
    const clientFamily = classifyMcpClient(clientName, userAgent, originHeader);
    const ms = Math.max(0, Math.min(60_000, Math.round(Number(durationMs) || 0)));

    this._bumpBoth('mcp_total', 1, now);
    this._bumpBoth(ok ? 'mcp_ok' : 'mcp_err', 1, now);
    this._bumpBoth('mcp_latency_ms_sum', ms, now);
    if (isDiscovery) {
      this._bumpBoth('mcp_discovery', 1, now);
    }
    this._bump(this.pendingDaily, utcDayKey(now), `mcp_methods.${safeMethod}`, 1);
    this._bump(this.pendingDaily, utcDayKey(now), `mcp_clients.${clientFamily}`, 1);

    if (toolName) {
      const safeTool = ALLOWED_MCP_TOOLS.has(toolName) ? toolName : 'other';
      this._bump(this.pendingDaily, utcDayKey(now), `mcp_tools.${safeTool}`, 1);
      this._bump(this.pendingDaily, utcDayKey(now), `mcp_tool_ms.${safeTool}`, ms);
      if (!ok) {
        this._bump(this.pendingDaily, utcDayKey(now), `mcp_tool_err.${safeTool}`, 1);
      }
    }
    if (resourceUri) {
      const safeRes = sanitizeFieldKey(resourceUri.replace(/^gaia:\/\//i, ''), 40);
      this._bump(this.pendingDaily, utcDayKey(now), `mcp_resources.${safeRes}`, 1);
    }
  }

  recordRestCall(endpointKey, durationMs = 0, ok = true) {
    const now = new Date();
    const key = sanitizeFieldKey(endpointKey, 32);
    const ms = Math.max(0, Math.min(60_000, Math.round(Number(durationMs) || 0)));
    this._bump(this.pendingDaily, utcDayKey(now), `rest_endpoints.${key}`, 1);
    this._bump(this.pendingDaily, utcDayKey(now), 'rest_total', 1);
    this._bump(this.pendingDaily, utcDayKey(now), 'rest_latency_ms_sum', ms);
    if (!ok) {
      this._bump(this.pendingDaily, utcDayKey(now), 'rest_err', 1);
    }
  }

  async flush() {
    if (this.flushing || (this.pendingDaily.size === 0 && this.pendingHourly.size === 0)) {
      return;
    }
    this.flushing = true;
    const dailySnapshot = this.pendingDaily;
    const hourlySnapshot = this.pendingHourly;
    this.pendingDaily = new Map();
    this.pendingHourly = new Map();
    this.pendingCount = 0;

    try {
      const batch = this.db.batch();
      const nowIso = new Date().toISOString();

      const applyMap = (collectionName, snapshot, dateField) => {
        for (const [docId, fields] of snapshot.entries()) {
          const ref = this.db.collection(collectionName).doc(docId);
          const payload = { [dateField]: docId, updated_utc: nowIso };
          for (const [dottedPath, delta] of fields.entries()) {
            const parts = dottedPath.split('.');
            if (parts.length === 1) {
              payload[parts[0]] = FieldValue.increment(delta);
            } else {
              if (!payload[parts[0]]) payload[parts[0]] = {};
              payload[parts[0]][parts[1]] = FieldValue.increment(delta);
            }
          }
          batch.set(ref, payload, { merge: true });
        }
      };

      applyMap('telemetry_daily', dailySnapshot, 'day_utc');
      applyMap('telemetry_hourly', hourlySnapshot, 'hour_utc');

      if (!this.metaWritten) {
        const metaRef = this.db.collection('telemetry_meta').doc('config');
        const metaSnap = await metaRef.get();
        if (!metaSnap.exists) {
          batch.set(metaRef, {
            tracking_enabled_utc: nowIso,
            schema_version: '1.0',
            privacy_mode: 'zero_pii_aggregated',
          });
        }
        this.metaWritten = true;
      }

      await batch.commit();
    } catch (err) {
      console.error('Telemetry flush error:', err instanceof Error ? err.message : String(err));
    } finally {
      this.flushing = false;
    }
  }
}

export async function readAdminTelemetrySummary(db, days = 14) {
  const safeDays = Math.max(1, Math.min(30, Number(days) || 14));
  const [metaDoc, dailySnap, hourlySnap] = await Promise.all([
    db.collection('telemetry_meta').doc('config').get(),
    db.collection('telemetry_daily').orderBy('day_utc', 'desc').limit(safeDays).get(),
    db.collection('telemetry_hourly').orderBy('hour_utc', 'desc').limit(48).get(),
  ]);

  return {
    meta: metaDoc.exists ? metaDoc.data() : { tracking_enabled_utc: null, privacy_mode: 'zero_pii_aggregated' },
    daily: dailySnap.docs.map((d) => d.data()).reverse(),
    hourly: hourlySnap.docs.map((d) => d.data()).reverse(),
  };
}
