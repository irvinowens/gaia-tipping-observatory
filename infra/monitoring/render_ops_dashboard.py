#!/usr/bin/env python3
"""
GAIA Tipping Observatory — Interactive Ops, Traffic & Resonance Dashboard Renderer

Co-designed by the UI/UX Design Swarm and Information Design Swarm.
Consumes `data_cache/ops_telemetry.json` and renders a self-contained, light/dark
theme-safe, 360px-responsive standalone HTML dashboard using Antigravity semantic
CSS variables and Tailwind CSS.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INPUT_JSON = ROOT / "data_cache" / "ops_telemetry.json"
DEFAULT_HTML = ROOT / "data_cache" / "gaia_ops_dashboard.html"


HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GAIA Observatory — Traffic, Resonance &amp; System Health</title>
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  <style>
    body {
      overflow-x: clip;
      font-variant-numeric: tabular-nums;
    }
    .tabnum { font-variant-numeric: tabular-nums; }
    .no-scrollbar { scrollbar-width: none; }
    .no-scrollbar::-webkit-scrollbar { display: none; }

    .pill-pass {
      color: var(--success);
      background: color-mix(in srgb, var(--success) 14%, transparent);
      border: 1px solid color-mix(in srgb, var(--success) 34%, transparent);
    }
    .pill-warn {
      color: var(--warning);
      background: color-mix(in srgb, var(--warning) 15%, transparent);
      border: 1px solid color-mix(in srgb, var(--warning) 36%, transparent);
    }
    .pill-crit {
      color: var(--error);
      background: color-mix(in srgb, var(--error) 14%, transparent);
      border: 1px solid color-mix(in srgb, var(--error) 36%, transparent);
    }
    .pill-muted {
      color: var(--muted-foreground);
      background: color-mix(in srgb, var(--muted-foreground) 10%, transparent);
      border: 1px solid var(--border);
    }
    .pill-primary {
      color: var(--primary);
      background: color-mix(in srgb, var(--primary) 13%, transparent);
      border: 1px solid color-mix(in srgb, var(--primary) 34%, transparent);
    }
    .bar-rail {
      background: color-mix(in srgb, var(--muted-foreground) 14%, transparent);
    }
    .tab-active {
      background: var(--primary);
      color: var(--primary-foreground);
      border-color: var(--primary);
    }
    .seg-active {
      background: var(--card);
      color: var(--foreground);
      box-shadow: 0 1px 2px color-mix(in srgb, var(--foreground) 10%, transparent);
    }
    button:focus-visible, a:focus-visible, summary:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; animation: none !important; }
    }
  </style>
</head>
<body class="bg-[var(--background)] text-[var(--foreground)] antialiased m-0 p-0">
  <div id="app" class="max-w-7xl mx-auto px-3 sm:px-5 py-4 space-y-4 min-w-0"></div>

  <script>
    const OPS_DATA = __OPS_DATA_JSON__;

    const state = {
      window: '7d',       // '24h' | '7d' | '14d'
      showProbes: false,  // false = Signal Only, true = All Logs (+Probes)
      tab: 'overview',    // 'overview' | 'resonance' | 'mcp' | 'health'
      hoverIdx: null,     // locked/hovered bucket index on timeline
      expandedEl: null,   // expanded element id in 11-element leaderboard
      forensicsTab: 'routes', // 'routes' | 'probes'
      copied: false,
      showAllElementsMobile: false,
    };

    function esc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function fmtInt(n) {
      return Number(n || 0).toLocaleString('en-US');
    }

    function fmtPct(num, den, digits = 1) {
      if (!den || den <= 0) return '—';
      return (100 * num / den).toFixed(digits) + '%';
    }

    function fmtDelta(curr, prev) {
      if (prev === null || prev === undefined || prev === 0) {
        return { text: 'baseline', cls: 'pill-muted' };
      }
      const diff = curr - prev;
      if (prev < 20) {
        const sign = diff > 0 ? '+' : '';
        return { text: `${sign}${diff} (low n)`, cls: 'pill-muted' };
      }
      const pct = ((diff / prev) * 100).toFixed(1);
      const sign = diff > 0 ? '+' : '';
      return {
        text: `${sign}${pct}%`,
        cls: diff >= 0 ? 'pill-pass' : 'pill-warn',
      };
    }

    function severityBadge(sev, customLabel) {
      if (sev === 'PASS' || sev === 'ALL SYSTEMS NOMINAL') {
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold pill-pass"><span>●</span><span>${esc(customLabel || sev)}</span></span>`;
      }
      if (sev === 'WARN' || sev === 'DEGRADED') {
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold pill-warn"><span>▲</span><span>${esc(customLabel || sev)}</span></span>`;
      }
      return `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold pill-crit"><span>■</span><span>${esc(customLabel || sev)}</span></span>`;
    }

    function buildSparkline(values, colorVar, width = 120, height = 28) {
      if (!values || values.length === 0) {
        return `<svg viewBox="0 0 ${width} ${height}" class="w-28 h-7 shrink-0"><line x1="2" y1="${height - 4}" x2="${width - 2}" y2="${height - 4}" stroke="var(--border)" stroke-dasharray="3 3" /></svg>`;
      }
      const maxVal = Math.max(1, ...values);
      const padX = 4;
      const padY = 4;
      const innerW = width - padX * 2;
      const innerH = height - padY * 2;
      const pts = values.map((v, i) => {
        const x = values.length === 1 ? padX + innerW / 2 : padX + (i / (values.length - 1)) * innerW;
        const y = padY + innerH - (v / maxVal) * innerH;
        return [x, y];
      });
      const poly = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      const last = pts[pts.length - 1];
      return `
        <svg viewBox="0 0 ${width} ${height}" class="w-28 h-7 shrink-0" aria-hidden="true">
          <polyline fill="none" stroke="var(${colorVar})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />
          <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6" fill="var(${colorVar})" />
        </svg>
      `;
    }

    function buildDigestMarkdown() {
      const cr = OPS_DATA.cloud_run.windows[state.window];
      const fs = OPS_DATA.firestore.windows[state.window];
      const p = cr.partition;
      const minTls = Math.min(...OPS_DATA.probes.domains.map((d) => d.tls_days_left ?? 999));
      const domainsOk = OPS_DATA.probes.domains.filter((d) => d.http_status === 200).length;
      const topEl = fs.elements[0];
      const topTool = fs.mcp_tools[0];
      const slo = p.signal_http > 0 ? ((1 - cr.error_rate_5xx) * 100).toFixed(2) + '%' : '100.00%';
      return [
        `# GAIA Tipping Observatory — Ops & Resonance Digest (${state.window})`,
        `- **Status:** ${OPS_DATA.overall_health.status} (${OPS_DATA.overall_health.summary})`,
        `- **Snapshot:** ${OPS_DATA.generated_pt} (${OPS_DATA.generated_utc}) · Revision \`${OPS_DATA.cloud_run.service.revision}\``,
        `- **Human Web Visits (Signal):** ${fmtInt(p.human_pages)} page views (${fmtInt(p.human_http)} HTTP reqs; ${fmtInt(p.probe)} scanner probes filtered)`,
        `- **AI / MCP Traffic:** ${fmtInt(p.ai_mcp)} calls (Firestore RPC/discovery: ${fmtInt(fs.scalars.mcp_total)})`,
        `- **Reliability:** ${slo} 5xx-free SLO · p50 ${cr.latency_ms.p50}ms · p95 ${cr.latency_ms.p95}ms · ${domainsOk}/4 domains HTTP 200 · Min TLS ${minTls}d`,
        `- **Top Resonance:** Element \`${topEl ? topEl.name : '—'}\` (${topEl ? topEl.inspections : 0} inspects) · MCP Tool \`${topTool ? topTool.name : '—'}\` (${topTool ? topTool.calls : 0} calls)`,
        `- **Science & Proofs:** ${OPS_DATA.science.co2_quarter} (${OPS_DATA.science.co2_ppm} ppm CO2, +${OPS_DATA.science.dT_5yr_C}°C) · Habitability ${OPS_DATA.science.habitability_pct}% · Lean 4 ${OPS_DATA.lean4.theorem_count}/${OPS_DATA.lean4.theorem_count} (${OPS_DATA.lean4.sorry_count} sorry)`,
        `- **GitHub Issues:** ${OPS_DATA.github.open_count} open on ${OPS_DATA.github.repo}`,
      ].join('\n');
    }

    function renderSynchronizedTimeline(crWin) {
      const tl = crWin.timeline || [];
      if (!tl.length) {
        return `<div class="text-xs text-[var(--muted-foreground)] py-8 text-center">No Cloud Run log buckets in this window.</div>`;
      }
      const W = 720;
      const padL = 44;
      const padR = 14;
      const plotW = W - padL - padR;
      const n = tl.length;
      const stepX = n > 1 ? plotW / (n - 1) : plotW;
      const barW = Math.max(6, Math.min(26, (plotW / Math.max(n, 1)) * 0.62));

      // Active bucket for fixed readout bar
      const idx = state.hoverIdx !== null && state.hoverIdx < n ? state.hoverIdx : n - 1;
      const cur = tl[idx];

      // Track A: Human pages (+ optional probes)
      const hVals = tl.map((b) => b.human_pages);
      const pVals = tl.map((b) => b.probes);
      const maxA = Math.max(1, ...hVals, ...(state.showProbes ? pVals : [0]));
      const hA = 128, topA = 10, botA = 20;
      const innerA = hA - topA - botA;
      const ptsA = tl.map((b, i) => {
        const x = n === 1 ? padL + plotW / 2 : padL + i * stepX;
        const y = topA + innerA - (b.human_pages / maxA) * innerA;
        return [x, y];
      });
      const lineA = ptsA.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      const areaA = `${padL},${topA + innerA} ${lineA} ${(n === 1 ? padL + plotW / 2 : padL + (n - 1) * stepX).toFixed(1)},${topA + innerA}`;

      let probeBarsA = '';
      if (state.showProbes) {
        probeBarsA = tl.map((b, i) => {
          const x = n === 1 ? padL + plotW / 2 : padL + i * stepX;
          const bh = (b.probes / maxA) * innerA;
          return `<rect x="${(x - barW / 2).toFixed(1)}" y="${(topA + innerA - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="var(--muted-foreground)" fill-opacity="0.28" />`;
        }).join('');
      }

      // Track B: MCP discrete vertical bars
      const mVals = tl.map((b) => b.ai_mcp);
      const maxB = Math.max(1, ...mVals);
      const hB = 88, topB = 10, botB = 16;
      const innerB = hB - topB - botB;
      const barsB = tl.map((b, i) => {
        const x = n === 1 ? padL + plotW / 2 : padL + i * stepX;
        const bh = (b.ai_mcp / maxB) * innerB;
        const y = topB + innerB - bh;
        const capErr = b.err_5xx > 0
          ? `<rect x="${(x - barW / 2).toFixed(1)}" y="${Math.max(topB, y - 4).toFixed(1)}" width="${barW.toFixed(1)}" height="3" fill="var(--error)" />`
          : '';
        return `<rect x="${(x - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(b.ai_mcp > 0 ? 3 : 0, bh).toFixed(1)}" rx="2" fill="var(--chart-2)" fill-opacity="${i === idx ? '1' : '0.82'}" />${capErr}`;
      }).join('');

      // Track C: Latency p50 & p95 vs 400ms SLO hairline
      const latVals = tl.map((b) => Math.max(b.p50_ms, b.p95_ms));
      const maxC = Math.max(450, ...latVals);
      const hC = 64, topC = 8, botC = 22;
      const innerC = hC - topC - botC;
      const sloY = topC + innerC - (400 / maxC) * innerC;
      const ptsP95 = tl.map((b, i) => {
        const x = n === 1 ? padL + plotW / 2 : padL + i * stepX;
        const y = topC + innerC - (b.p95_ms / maxC) * innerC;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      const ptsP50 = tl.map((b, i) => {
        const x = n === 1 ? padL + plotW / 2 : padL + i * stepX;
        const y = topC + innerC - (b.p50_ms / maxC) * innerC;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');

      // Sparse X-axis tick labels (>= 12px)
      const labelStep = n <= 7 ? 1 : n <= 14 ? 2 : 4;
      const xLabels = tl.map((b, i) => {
        if (i !== 0 && i !== n - 1 && i % labelStep !== 0) return '';
        const x = n === 1 ? padL + plotW / 2 : padL + i * stepX;
        return `<text x="${x.toFixed(1)}" y="${hC - 4}" text-anchor="middle" font-size="12" fill="var(--muted-foreground)">${esc(b.label)}</text>`;
      }).join('');

      const activeX = n === 1 ? padL + plotW / 2 : padL + idx * stepX;

      // Invisible interactive hit columns for desktop hover & mobile tap
      const hitCols = (totalH) => tl.map((_, i) => {
        const x = n === 1 ? padL : padL + i * stepX - stepX / 2;
        const w = n === 1 ? plotW : stepX;
        return `<rect x="${Math.max(padL, x).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${totalH}" fill="transparent" class="cursor-pointer" data-tl-idx="${i}" />`;
      }).join('');

      return `
        <div class="space-y-2">
          <!-- Fixed tap/hover readout strip (never clips on 360px mobile) -->
          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs">
            <span class="font-semibold text-[var(--foreground)]">${esc(cur.full_label)}</span>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 tabnum">
              <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:var(--chart-1)"></span>Human: <strong>${fmtInt(cur.human_pages)}</strong></span>
              <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:var(--chart-2)"></span>MCP/AI: <strong>${fmtInt(cur.ai_mcp)}</strong></span>
              ${state.showProbes ? `<span class="inline-flex items-center gap-1.5 text-[var(--muted-foreground)]"><span class="w-2.5 h-2.5 rounded-sm bg-[var(--muted-foreground)] opacity-40"></span>Probes: <strong>${fmtInt(cur.probes)}</strong></span>` : ''}
              <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm" style="background:var(--chart-4)"></span>p95: <strong>${cur.p95_ms} ms</strong></span>
            </div>
          </div>

          <div class="w-full overflow-x-auto">
            <div class="min-w-[460px] space-y-1">
              <!-- Track A -->
              <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] px-1">
                <span>Track A · Human Web Visits ${state.showProbes ? '(+ Filtered Probes overlay)' : '(Signal Only)'}</span>
                <span>Peak ${fmtInt(maxA)}</span>
              </div>
              <svg viewBox="0 0 ${W} ${hA}" class="w-full h-auto block">
                <line x1="${padL}" y1="${topA}" x2="${W - padR}" y2="${topA}" stroke="var(--border)" stroke-dasharray="3 3" stroke-opacity="0.55" />
                <line x1="${padL}" y1="${topA + innerA / 2}" x2="${W - padR}" y2="${topA + innerA / 2}" stroke="var(--border)" stroke-dasharray="3 3" stroke-opacity="0.45" />
                <line x1="${padL}" y1="${topA + innerA}" x2="${W - padR}" y2="${topA + innerA}" stroke="var(--border)" />
                <text x="${padL - 6}" y="${topA + 4}" text-anchor="end" font-size="12" fill="var(--muted-foreground)">${fmtInt(maxA)}</text>
                <text x="${padL - 6}" y="${topA + innerA + 4}" text-anchor="end" font-size="12" fill="var(--muted-foreground)">0</text>
                ${probeBarsA}
                <polygon points="${areaA}" fill="var(--chart-1)" fill-opacity="0.15" />
                <polyline fill="none" stroke="var(--chart-1)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${lineA}" />
                <line x1="${activeX.toFixed(1)}" y1="${topA}" x2="${activeX.toFixed(1)}" y2="${topA + innerA}" stroke="var(--primary)" stroke-dasharray="2 2" stroke-opacity="0.7" />
                <circle cx="${ptsA[idx][0].toFixed(1)}" cy="${ptsA[idx][1].toFixed(1)}" r="4" fill="var(--chart-1)" stroke="var(--card)" stroke-width="1.5" />
                ${hitCols(hA)}
              </svg>

              <!-- Track B -->
              <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] px-1 pt-1">
                <span>Track B · AI / MCP Agent Calls (Discrete Buckets)</span>
                <span>Peak ${fmtInt(maxB)}</span>
              </div>
              <svg viewBox="0 0 ${W} ${hB}" class="w-full h-auto block">
                <line x1="${padL}" y1="${topB}" x2="${W - padR}" y2="${topB}" stroke="var(--border)" stroke-dasharray="3 3" stroke-opacity="0.55" />
                <line x1="${padL}" y1="${topB + innerB}" x2="${W - padR}" y2="${topB + innerB}" stroke="var(--border)" />
                <text x="${padL - 6}" y="${topB + 4}" text-anchor="end" font-size="12" fill="var(--muted-foreground)">${fmtInt(maxB)}</text>
                <text x="${padL - 6}" y="${topB + innerB + 4}" text-anchor="end" font-size="12" fill="var(--muted-foreground)">0</text>
                ${barsB}
                <line x1="${activeX.toFixed(1)}" y1="${topB}" x2="${activeX.toFixed(1)}" y2="${topB + innerB}" stroke="var(--primary)" stroke-dasharray="2 2" stroke-opacity="0.7" />
                ${hitCols(hB)}
              </svg>

              <!-- Track C -->
              <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)] px-1 pt-1">
                <span>Track C · Signal Latency (p50 muted · p95 amber · 400ms SLO dashed)</span>
                <span>Max ${Math.round(maxC)} ms</span>
              </div>
              <svg viewBox="0 0 ${W} ${hC}" class="w-full h-auto block">
                <line x1="${padL}" y1="${sloY.toFixed(1)}" x2="${W - padR}" y2="${sloY.toFixed(1)}" stroke="var(--warning)" stroke-dasharray="4 3" stroke-opacity="0.75" />
                <line x1="${padL}" y1="${topC + innerC}" x2="${W - padR}" y2="${topC + innerC}" stroke="var(--border)" />
                <text x="${padL - 6}" y="${(sloY + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--warning)">400</text>
                <polyline fill="none" stroke="var(--muted-foreground)" stroke-opacity="0.65" stroke-width="1.5" points="${ptsP50}" />
                <polyline fill="none" stroke="var(--chart-4)" stroke-width="2" points="${ptsP95}" />
                <line x1="${activeX.toFixed(1)}" y1="${topC}" x2="${activeX.toFixed(1)}" y2="${topC + innerC}" stroke="var(--primary)" stroke-dasharray="2 2" stroke-opacity="0.7" />
                ${xLabels}
                ${hitCols(hC)}
              </svg>
            </div>
          </div>
          <div class="text-xs text-[var(--muted-foreground)]">Hover or tap any column to inspect exact bucket counts and latency.</div>
        </div>
      `;
    }

    function renderColdStartBanner() {
      const fs = OPS_DATA.firestore;
      if (fs.collection_status === 'error') {
        return `
          <div class="rounded-lg border px-3.5 py-2.5 text-xs pill-crit flex items-center justify-between gap-2">
            <span><strong>■ First-Party Telemetry Read Error:</strong> ${esc(fs.error || 'Firestore unavailable')} — Cloud Run logs above remain live.</span>
          </div>
        `;
      }
      if (!fs.tracking_enabled_utc || fs.is_cold_start) {
        const since = fs.tracking_enabled_utc
          ? `Live since ${esc(fs.tracking_enabled_utc.slice(0, 16).replace('T', ' '))} UTC`
          : 'Awaiting first browser / MCP event after deploy';
        return `
          <div class="rounded-lg border border-dashed border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs text-[var(--muted-foreground)] flex flex-wrap items-center justify-between gap-2">
            <span><strong class="text-[var(--foreground)]">○ COLLECTING · NEW</strong> — First-party zero-PII click &amp; MCP tool telemetry (${since}). Cloud Run 14-day HTTP logs in Overview remain complete.</span>
            <span class="pill-muted px-2 py-0.5 rounded-full">Zero PII · Zero Cookies</span>
          </div>
        `;
      }
      return `
        <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-xs text-[var(--muted-foreground)] flex flex-wrap items-center justify-between gap-2">
          <span>First-party aggregated telemetry active since <strong class="text-[var(--foreground)]">${esc(fs.tracking_enabled_utc.slice(0, 10))}</strong> (${fs.days_captured}d captured).</span>
          <span class="pill-pass px-2 py-0.5 rounded-full">● Zero PII · Aggregated</span>
        </div>
      `;
    }

    function renderRankedBars(items, colorVar, emptyText) {
      if (!items.length) {
        return `<div class="text-xs text-[var(--muted-foreground)] py-4 text-center border border-dashed border-[var(--border)] rounded-lg">${esc(emptyText)}</div>`;
      }
      const total = items.reduce((acc, x) => acc + (x.count || 0), 0);
      const maxC = Math.max(1, ...items.map((x) => x.count || 0));
      return `
        <div class="space-y-2.5">
          ${items.map((it) => {
            const pctW = total > 0 ? Math.max(it.count > 0 ? 3 : 0, (it.count / maxC) * 100) : 0;
            const share = total > 0 ? fmtPct(it.count, total) : '0.0%';
            return `
              <div class="space-y-1">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="truncate text-[var(--foreground)] font-medium">${esc(it.label)}</span>
                  <span class="shrink-0 tabnum text-[var(--muted-foreground)]"><strong class="text-[var(--foreground)]">${fmtInt(it.count)}</strong> · ${share}</span>
                </div>
                <div class="h-2 w-full rounded-full bar-rail overflow-hidden">
                  <div class="h-full rounded-full" style="width:${pctW.toFixed(1)}%; background:var(${colorVar});"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    function renderOverviewTab(crWin, fsWin) {
      const p = crWin.partition;
      const topEl = fsWin.elements.find((e) => e.inspections > 0) || fsWin.elements[0];
      const topTool = fsWin.mcp_tools.find((t) => t.calls > 0) || fsWin.mcp_tools[0];
      const topPaper = [...fsWin.papers].sort((a, b) => b.opens - a.opens)[0];

      // 5-class partition bar
      const parts = [
        { label: 'Human HTTP', count: p.human_http, color: 'var(--chart-1)' },
        { label: 'AI / MCP', count: p.ai_mcp, color: 'var(--chart-2)' },
        { label: 'Good Crawlers', count: p.crawler, color: 'var(--chart-3)' },
        { label: 'Synthetic', count: p.synthetic, color: 'var(--chart-5)' },
        { label: 'Filtered Probes', count: p.probe, color: 'var(--muted-foreground)' },
      ];
      const rawTotal = Math.max(1, p.raw);

      const domainItems = Object.entries(crWin.domains).map(([d, c]) => ({ label: d, count: c }));
      // Merge external referrers (prefer Firestore first-party if populated, else Cloud Run referrers)
      const extRefs = fsWin.referrers.length > 0 ? fsWin.referrers : crWin.referrers;
      const refItems = extRefs.map((r) => ({ label: r.domain, count: r.count }));

      return `
        <div class="space-y-4">
          <!-- Dual-Audience Resonance Bridge Strip -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs uppercase tracking-wider text-[var(--muted-foreground)] font-semibold">Top Human Resonance (${state.window})</div>
                <div class="text-sm font-semibold text-[var(--foreground)] truncate mt-0.5">
                  ${topEl && topEl.inspections > 0 ? `${esc(topEl.name)} (${fmtInt(topEl.inspections)} inspects)` : 'Awaiting first biome clicks'}
                  ${topPaper && topPaper.opens > 0 ? ` · ${esc(topPaper.id === 'paper1' ? 'Paper I' : 'Paper II')} (${fmtInt(topPaper.opens)} opens)` : ''}
                </div>
              </div>
              <button data-goto-tab="resonance" class="shrink-0 min-h-[36px] px-3 rounded-lg text-xs font-medium pill-primary hover:opacity-90 cursor-pointer">Explore →</button>
            </div>
            <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs uppercase tracking-wider text-[var(--muted-foreground)] font-semibold">Top AI / MCP Tool Executed (${state.window})</div>
                <div class="text-sm font-semibold text-[var(--foreground)] truncate mt-0.5">
                  ${topTool && topTool.calls > 0 ? `<code>${esc(topTool.name)}</code> (${fmtInt(topTool.calls)} calls${topTool.avg_ms !== null ? `, ${topTool.avg_ms}ms` : ''})` : `${fmtInt(p.ai_mcp)} MCP log hits · awaiting first tool calls`}
                </div>
              </div>
              <button data-goto-tab="mcp" class="shrink-0 min-h-[36px] px-3 rounded-lg text-xs font-medium pill-primary hover:opacity-90 cursor-pointer">MCP View →</button>
            </div>
          </div>

          <!-- Primary Traffic Canvas: 8-col Timeline + 4-col Composition -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section class="lg:col-span-8 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3 min-w-0">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="text-sm font-semibold text-[var(--foreground)]">Synchronized Site, MCP &amp; Latency Timeline</h2>
                  <p class="text-xs text-[var(--muted-foreground)]">Cloud Run access logs (${state.window === '24h' ? 'hourly PT buckets' : 'daily UTC buckets'}) · aligned small multiples</p>
                </div>
                <span class="text-xs pill-muted px-2.5 py-0.5 rounded-full tabnum">${fmtInt(p.raw)} raw logs</span>
              </div>
              ${renderSynchronizedTimeline(crWin)}
            </section>

            <aside class="lg:col-span-4 space-y-4 min-w-0">
              <!-- 5-Class Log Partition -->
              <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <h3 class="text-sm font-semibold text-[var(--foreground)]">Traffic Partition (Exact 5-Class)</h3>
                  <span class="text-xs text-[var(--muted-foreground)] tabnum">Signal ${fmtPct(p.signal_http, p.raw)}</span>
                </div>
                <div class="h-3 w-full rounded-full overflow-hidden flex bar-rail">
                  ${parts.map((pt) => {
                    const w = (pt.count / rawTotal) * 100;
                    if (w <= 0) return '';
                    return `<div title="${esc(pt.label)}: ${fmtInt(pt.count)}" style="width:${w.toFixed(2)}%; background:${pt.color}; opacity:${pt.label === 'Filtered Probes' ? '0.45' : '0.92'};"></div>`;
                  }).join('')}
                </div>
                <div class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  ${parts.map((pt) => `
                    <div class="flex items-center justify-between gap-1">
                      <span class="inline-flex items-center gap-1.5 text-[var(--muted-foreground)] truncate">
                        <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${pt.color}; opacity:${pt.label === 'Filtered Probes' ? '0.45' : '1'};"></span>
                        <span class="truncate">${esc(pt.label)}</span>
                      </span>
                      <span class="font-medium text-[var(--foreground)] tabnum">${fmtInt(pt.count)}</span>
                    </div>
                  `).join('')}
                </div>
              </div>

              <!-- 4-Domain Split -->
              <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <h3 class="text-sm font-semibold text-[var(--foreground)]">Domain Traffic Split (Signal)</h3>
                ${renderRankedBars(domainItems, '--chart-1', 'No signal traffic across custom domains in this window.')}
              </div>

              <!-- Top External Referrers -->
              <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <h3 class="text-sm font-semibold text-[var(--foreground)]">Top External Referrers</h3>
                ${renderRankedBars(refItems, '--chart-3', 'Direct traffic only — no external referrers yet in this window.')}
              </div>
            </aside>
          </div>
        </div>
      `;
    }

    function renderResonanceTab(crWin, fsWin) {
      const routeMap = [
        { label: 'Home & Quarterly Dispatch (/)', count: fsWin.routes.dispatch || 0 },
        { label: '3D Tipping Globe (/globe)', count: fsWin.routes.globe || 0 },
        { label: 'Scientific Papers (/papers)', count: fsWin.routes.papers || 0 },
        { label: 'MCP & Developer Portal (/mcp)', count: fsWin.routes.mcp || 0 },
      ].sort((a, b) => b.count - a.count);

      const dev = fsWin.devices;
      const devTotal = (dev.desktop || 0) + (dev.mobile || 0) + (dev.tablet || 0);

      const regimeItems = [
        { label: 'Central Structured Prior (44.9%)', count: fsWin.regimes.central || 0 },
        { label: 'High-Friction Pessimistic (8.9%)', count: fsWin.regimes.pessimistic || 0 },
        { label: 'Accelerated Cooperation (92.7%)', count: fsWin.regimes.optimistic || 0 },
      ].sort((a, b) => b.count - a.count);

      const gasItems = Object.entries(fsWin.simulations_by_gas || {})
        .map(([g, c]) => ({ label: g === 'alert_launch' ? 'Alert Launch Simulation' : `${g} Dispersion & Warming`, count: c }))
        .sort((a, b) => b.count - a.count);

      const els = fsWin.elements || [];
      const maxInspect = Math.max(1, ...els.map((e) => e.inspections));
      const totalInspect = els.reduce((a, e) => a + e.inspections, 0);

      return `
        <div class="space-y-4">
          ${renderColdStartBanner()}

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <!-- Section Views & Device Split -->
            <div class="lg:col-span-5 space-y-4">
              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <h2 class="text-sm font-semibold text-[var(--foreground)]">Site Section Views</h2>
                  <span class="text-xs text-[var(--muted-foreground)] tabnum">${fmtInt(fsWin.scalars.site_views)} total</span>
                </div>
                ${renderRankedBars(routeMap, '--chart-1', '0 first-party views recorded in window.')}

                <!-- Device Class Bar -->
                <div class="pt-3 border-t border-[var(--border)] space-y-2">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-medium text-[var(--foreground)]">Device Class</span>
                    <span class="text-[var(--muted-foreground)] tabnum">
                      Desktop ${fmtPct(dev.desktop, devTotal)} · Mobile ${fmtPct(dev.mobile, devTotal)}${dev.tablet > 0 ? ` · Tablet ${fmtPct(dev.tablet, devTotal)}` : ''}
                    </span>
                  </div>
                  <div class="h-2.5 w-full rounded-full bar-rail overflow-hidden flex">
                    ${devTotal > 0 ? `
                      <div style="width:${(100 * dev.desktop / devTotal).toFixed(1)}%; background:var(--chart-1);"></div>
                      <div style="width:${(100 * dev.mobile / devTotal).toFixed(1)}%; background:var(--chart-3);"></div>
                      <div style="width:${(100 * dev.tablet / devTotal).toFixed(1)}%; background:var(--chart-5);"></div>
                    ` : ''}
                  </div>
                </div>
              </section>

              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <h2 class="text-sm font-semibold text-[var(--foreground)]">Habitability Prior-Regime Exploration</h2>
                ${renderRankedBars(regimeItems, '--chart-3', '0 prior-regime switches recorded yet.')}
              </section>

              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <h2 class="text-sm font-semibold text-[var(--foreground)]">3D Dispersion Simulations by Gas</h2>
                  <span class="text-xs text-[var(--muted-foreground)] tabnum">${fmtInt(fsWin.scalars.simulations_total)} runs</span>
                </div>
                ${renderRankedBars(gasItems, '--chart-4', '0 interactive 3D simulations triggered in this window.')}
              </section>
            </div>

            <!-- Papers Matrix & 11 Tipping Elements Leaderboard -->
            <div class="lg:col-span-7 space-y-4">
              <!-- Paper I vs Paper II Conversion Matrix -->
              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div>
                  <h2 class="text-sm font-semibold text-[var(--foreground)]">Scientific Papers &amp; Lean 4 Proof Resonance</h2>
                  <p class="text-xs text-[var(--muted-foreground)]">Paper opens and high-intent scientific verification actions</p>
                </div>
                <div class="overflow-x-auto">
                  <table class="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                        <th class="py-2 pr-3 font-medium">Pre-Print</th>
                        <th class="py-2 px-2 text-right font-medium">Opens</th>
                        <th class="py-2 px-2 text-right font-medium">Print/PDF</th>
                        <th class="py-2 px-2 text-right font-medium">Critique</th>
                        <th class="py-2 px-2 text-right font-medium">Lean 4</th>
                        <th class="py-2 pl-2 text-right font-medium">Action %</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[var(--border)] tabnum">
                      ${fsWin.papers.map((pp) => `
                        <tr>
                          <td class="py-2.5 pr-3 font-medium text-[var(--foreground)]">${esc(pp.label)}</td>
                          <td class="py-2.5 px-2 text-right font-semibold">${fmtInt(pp.opens)}</td>
                          <td class="py-2.5 px-2 text-right">${fmtInt(pp.print_pdf)}</td>
                          <td class="py-2.5 px-2 text-right">${fmtInt(pp.github_critique)}</td>
                          <td class="py-2.5 px-2 text-right">${fmtInt(pp.lean_proofs)}</td>
                          <td class="py-2.5 pl-2 text-right text-[var(--muted-foreground)]">${pp.action_rate !== null ? (pp.action_rate * 100).toFixed(1) + '%' : '—'}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </section>

              <!-- 11 Tipping Elements Leaderboard -->
              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 class="text-sm font-semibold text-[var(--foreground)]">11 Tipping Elements — 3D Globe Inspection Leaderboard</h2>
                    <p class="text-xs text-[var(--muted-foreground)]">Click any biome row to inspect its gas profile and simulation activity (honest 0 rails retained)</p>
                  </div>
                  <span class="text-xs pill-muted px-2.5 py-0.5 rounded-full tabnum">${fmtInt(totalInspect)} total inspects</span>
                </div>
                <div class="divide-y divide-[var(--border)]">
                  ${els.map((el) => {
                    const barW = totalInspect > 0 ? Math.max(el.inspections > 0 ? 3 : 0, (el.inspections / maxInspect) * 100) : 0;
                    const isOpen = state.expandedEl === el.id;
                    const tierCls = el.tier === 'ADVISORY' ? 'pill-warn' : el.tier === 'WARNING' || el.tier === 'CRITICAL' ? 'pill-crit' : 'pill-muted';
                    return `
                      <div class="py-2">
                        <button data-el-toggle="${esc(el.id)}" aria-expanded="${isOpen}" class="w-full text-left min-h-[40px] flex flex-col gap-1.5 cursor-pointer hover:opacity-90">
                          <div class="flex items-center justify-between gap-2 text-xs">
                            <span class="font-medium text-[var(--foreground)] truncate">${esc(el.name)}</span>
                            <div class="flex items-center gap-2 shrink-0 tabnum">
                              ${el.simulations > 0 ? `<span class="px-2 py-0.5 rounded-full pill-primary">${fmtInt(el.simulations)} sims</span>` : ''}
                              <span class="text-[var(--muted-foreground)]"><strong class="text-[var(--foreground)]">${fmtInt(el.inspections)}</strong> · ${totalInspect > 0 ? fmtPct(el.inspections, totalInspect) : '0.0%'}</span>
                            </div>
                          </div>
                          <div class="h-2 w-full rounded-full bar-rail overflow-hidden">
                            <div class="h-full rounded-full" style="width:${barW.toFixed(1)}%; background:var(--chart-1);"></div>
                          </div>
                        </button>
                        ${isOpen ? `
                          <div class="mt-2 ml-2 pl-3 border-l-2 border-[var(--primary)] text-xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-3 py-1">
                            <span>Element ID: <code class="text-[var(--foreground)]">${esc(el.id)}</code></span>
                            <span>Primary Gas: <strong class="text-[var(--foreground)]">${esc(el.gas)}</strong></span>
                            <span>Current Tier: <span class="px-2 py-0.5 rounded-full ${tierCls}">${esc(el.tier)}</span></span>
                            <span>3D Simulations Triggered: <strong class="text-[var(--foreground)]">${fmtInt(el.simulations)}</strong></span>
                          </div>
                        ` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
              </section>
            </div>
          </div>
        </div>
      `;
    }

    function renderMcpTab(crWin, fsWin) {
      const funnel = fsWin.mcp_funnel || [];
      const maxFunnel = Math.max(1, ...funnel.map((f) => f.count));
      const execShare = fsWin.mcp_execution_share;
      const portalActs = fsWin.mcp_portal_actions || {};
      const snippetCopies = [
        { label: 'Claude Desktop Config', count: portalActs.copy_claude || 0 },
        { label: 'Cursor MCP Config', count: portalActs.copy_cursor || 0 },
        { label: 'Python Example', count: portalActs.copy_python || 0 },
        { label: 'cURL Example', count: portalActs.copy_curl || 0 },
      ].sort((a, b) => b.count - a.count);

      return `
        <div class="space-y-4">
          ${renderColdStartBanner()}

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <!-- MCP Protocol Funnel & Client Families -->
            <div class="lg:col-span-5 space-y-4">
              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <h2 class="text-sm font-semibold text-[var(--foreground)]">MCP Protocol Funnel</h2>
                    <p class="text-xs text-[var(--muted-foreground)]">Discovery vs. real scientific tool execution</p>
                  </div>
                  <span class="text-xs px-2.5 py-0.5 rounded-full pill-primary tabnum">
                    Exec Share: ${execShare !== null ? (execShare * 100).toFixed(1) + '%' : '—'}
                  </span>
                </div>
                <div class="space-y-2.5">
                  ${funnel.map((st) => {
                    const w = st.count > 0 ? Math.max(4, (st.count / maxFunnel) * 100) : 0;
                    return `
                      <div class="space-y-1">
                        <div class="flex items-center justify-between text-xs">
                          <span class="font-medium text-[var(--foreground)]">${esc(st.stage)}</span>
                          <span class="tabnum font-semibold text-[var(--foreground)]">${fmtInt(st.count)}</span>
                        </div>
                        <div class="h-2 w-full rounded-full bar-rail overflow-hidden">
                          <div class="h-full rounded-full" style="width:${w.toFixed(1)}%; background:var(--chart-2);"></div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </section>

              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <h2 class="text-sm font-semibold text-[var(--foreground)]">AI Client &amp; Agent Families</h2>
                ${renderRankedBars(fsWin.mcp_clients || [], '--chart-2', '0 AI/MCP client calls recorded in Firestore yet (check Overview for 14d Cloud Run MCP logs).')}
              </section>

              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <h2 class="text-sm font-semibold text-[var(--foreground)]">Developer Quickstart Snippet Copies</h2>
                ${renderRankedBars(snippetCopies, '--chart-3', '0 snippet copies recorded in this window.')}
              </section>
            </div>

            <!-- Ranked MCP Tools Table & REST Endpoints -->
            <div class="lg:col-span-7 space-y-4">
              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 class="text-sm font-semibold text-[var(--foreground)]">MCP Tool Resonance &amp; Latency (All 7 Tools)</h2>
                    <p class="text-xs text-[var(--muted-foreground)]">Exact call count, share, average latency, and JSON-RPC error rate per tool</p>
                  </div>
                  <span class="text-xs pill-muted px-2.5 py-0.5 rounded-full tabnum">
                    ${fmtInt(fsWin.scalars.mcp_total)} tracked calls · ${fmtInt(crWin.partition.ai_mcp)} Cloud Run MCP hits
                  </span>
                </div>
                <div class="overflow-x-auto">
                  <table class="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                        <th class="py-2 pr-3 font-medium">Tool Name</th>
                        <th class="py-2 px-2 text-right font-medium">Calls</th>
                        <th class="py-2 px-2 text-right font-medium">Share</th>
                        <th class="py-2 px-2 text-right font-medium">Avg ms</th>
                        <th class="py-2 pl-2 text-right font-medium">Err %</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[var(--border)] tabnum">
                      ${(fsWin.mcp_tools || []).map((t) => {
                        const errCls = t.err_rate > 0.02 ? 'pill-crit' : t.err_rate > 0 ? 'pill-warn' : 'pill-pass';
                        return `
                          <tr>
                            <td class="py-2.5 pr-3">
                              <div class="font-mono text-xs text-[var(--foreground)]">${esc(t.name)}</div>
                              <div class="h-1.5 w-full rounded-full bar-rail overflow-hidden mt-1">
                                <div class="h-full rounded-full" style="width:${(t.share * 100).toFixed(1)}%; background:var(--chart-2);"></div>
                              </div>
                            </td>
                            <td class="py-2.5 px-2 text-right font-semibold">${fmtInt(t.calls)}</td>
                            <td class="py-2.5 px-2 text-right text-[var(--muted-foreground)]">${(t.share * 100).toFixed(1)}%</td>
                            <td class="py-2.5 px-2 text-right">${t.avg_ms !== null ? `${t.avg_ms} ms` : '—'}</td>
                            <td class="py-2.5 pl-2 text-right">
                              <span class="px-2 py-0.5 rounded-full ${t.calls === 0 ? 'pill-muted' : errCls}">${t.calls === 0 ? '—' : (t.err_rate * 100).toFixed(1) + '%'}</span>
                            </td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              </section>

              <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
                <h2 class="text-sm font-semibold text-[var(--foreground)]">Top Direct REST API Endpoints</h2>
                ${renderRankedBars(
                  (fsWin.rest_endpoints || []).map((r) => ({ label: `/api/${r.endpoint.replace(/_/g, '/')}`, count: r.count })),
                  '--chart-5',
                  '0 REST API counter hits recorded in Firestore yet.'
                )}
              </section>
            </div>
          </div>
        </div>
      `;
    }

    function renderHealthTab(crWin) {
      const domains = OPS_DATA.probes.domains || [];
      const smokes = OPS_DATA.probes.smoke_probes || [];
      const sc = crWin.status_codes;
      const scTotal = Math.max(1, sc['2xx'] + sc['3xx'] + sc['4xx'] + sc['5xx']);

      return `
        <div class="space-y-4">
          <!-- 4 Custom Domains Edge, TLS & CSP Matrix -->
          <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-semibold text-[var(--foreground)]">4-Domain Edge, TLS Certificate &amp; CSP Integrity Matrix</h2>
                <p class="text-xs text-[var(--muted-foreground)]">Thresholds: TTFB PASS &le;300ms · WARN 301–800ms · TLS PASS &gt;30d · WARN 15–30d · CRIT &le;14d</p>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-xs pill-pass px-2.5 py-0.5 rounded-full">${OPS_DATA.probes.source === 'gcp-cloud-run-job' ? 'GCP Cloud Run Prober (us-east1)' : esc(OPS_DATA.probes.source || 'Live Synthetic Probe')}</span>
                ${(OPS_DATA.probes.uptime_checks && OPS_DATA.probes.uptime_checks.count) ? `<span class="text-xs pill-muted px-2.5 py-0.5 rounded-full">${OPS_DATA.probes.uptime_checks.count}/4 GCP 24/7 Uptime Checks</span>` : ''}
              </div>
            </div>

            <!-- Desktop table -->
            <div class="hidden sm:block overflow-x-auto">
              <table class="w-full text-xs text-left border-collapse">
                <thead>
                  <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                    <th class="py-2 pr-3 font-medium">Domain</th>
                    <th class="py-2 px-2 font-medium">Status</th>
                    <th class="py-2 px-2 text-right font-medium">HTTPS</th>
                    <th class="py-2 px-2 text-right font-medium">TTFB</th>
                    <th class="py-2 px-2 text-right font-medium">TLS Expiry</th>
                    <th class="py-2 pl-2 text-right font-medium">CSP Header</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border)] tabnum">
                  ${domains.map((d) => {
                    const tlsCls = d.tls_days_left === null ? 'pill-crit' : d.tls_days_left > 30 ? 'pill-pass' : d.tls_days_left > 14 ? 'pill-warn' : 'pill-crit';
                    const cspCls = d.csp_status === 'PASS' ? 'pill-pass' : d.csp_status === 'DRIFT' ? 'pill-warn' : 'pill-crit';
                    return `
                      <tr>
                        <td class="py-2.5 pr-3 font-medium text-[var(--foreground)]">${esc(d.domain)}</td>
                        <td class="py-2.5 px-2">${severityBadge(d.severity)}</td>
                        <td class="py-2.5 px-2 text-right font-semibold">${d.http_status || 'ERR'}</td>
                        <td class="py-2.5 px-2 text-right">${d.ttfb_ms} ms</td>
                        <td class="py-2.5 px-2 text-right"><span class="px-2 py-0.5 rounded-full ${tlsCls}">${d.tls_days_left !== null ? d.tls_days_left + ' d' : 'ERR'}</span></td>
                        <td class="py-2.5 pl-2 text-right"><span class="px-2 py-0.5 rounded-full ${cspCls}">${esc(d.csp_status)}</span></td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- Mobile 360px stacked cards -->
            <div class="sm:hidden space-y-2.5">
              ${domains.map((d) => `
                <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 space-y-1.5 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-[var(--foreground)] truncate">${esc(d.domain)}</span>
                    ${severityBadge(d.severity)}
                  </div>
                  <div class="grid grid-cols-3 gap-2 pt-1 tabnum text-[var(--muted-foreground)]">
                    <div>HTTP <strong class="text-[var(--foreground)]">${d.http_status || 'ERR'}</strong></div>
                    <div>TTFB <strong class="text-[var(--foreground)]">${d.ttfb_ms}ms</strong></div>
                    <div>TLS <strong class="text-[var(--foreground)]">${d.tls_days_left !== null ? d.tls_days_left + 'd' : 'ERR'}</strong></div>
                  </div>
                </div>
              `).join('')}
            </div>
          </section>

          <!-- Cloud Run SLO + Live Functional Smoke Probes -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold text-[var(--foreground)]">Cloud Run Reliability (${state.window})</h2>
                <code class="text-xs text-[var(--muted-foreground)]">${esc(OPS_DATA.cloud_run.service.revision)}</code>
              </div>
              <div class="grid grid-cols-3 gap-2 text-xs tabnum">
                <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5">
                  <div class="text-[var(--muted-foreground)]">p50 Latency</div>
                  <div class="text-base font-semibold mt-0.5">${crWin.latency_ms.p50} ms</div>
                </div>
                <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5">
                  <div class="text-[var(--muted-foreground)]">p95 Latency</div>
                  <div class="text-base font-semibold mt-0.5">${crWin.latency_ms.p95} ms</div>
                </div>
                <div class="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5">
                  <div class="text-[var(--muted-foreground)]">5xx Signal Rate</div>
                  <div class="text-base font-semibold mt-0.5">${(crWin.error_rate_5xx * 100).toFixed(2)}%</div>
                </div>
              </div>
              <div class="space-y-1.5 pt-1">
                <div class="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Signal HTTP Status Codes</span>
                  <span class="tabnum">2xx: ${fmtInt(sc['2xx'])} · 3xx: ${fmtInt(sc['3xx'])} · 4xx: ${fmtInt(sc['4xx'])} · 5xx: ${fmtInt(sc['5xx'])}</span>
                </div>
                <div class="h-2.5 w-full rounded-full overflow-hidden flex bar-rail">
                  <div style="width:${(100 * sc['2xx'] / scTotal).toFixed(1)}%; background:var(--success);"></div>
                  <div style="width:${(100 * sc['3xx'] / scTotal).toFixed(1)}%; background:var(--chart-3);"></div>
                  <div style="width:${(100 * sc['4xx'] / scTotal).toFixed(1)}%; background:var(--warning);"></div>
                  <div style="width:${(100 * sc['5xx'] / scTotal).toFixed(1)}%; background:var(--error);"></div>
                </div>
              </div>
            </section>

            <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2.5">
              <h2 class="text-sm font-semibold text-[var(--foreground)]">Live REST &amp; MCP JSON-RPC Smoke Probes</h2>
              <div class="divide-y divide-[var(--border)]">
                ${smokes.map((sp) => `
                  <div class="py-2 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <div class="font-medium text-[var(--foreground)] truncate">${esc(sp.name)}</div>
                      <div class="text-[var(--muted-foreground)] truncate">${esc(sp.detail)}</div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0 tabnum">
                      <span class="text-[var(--muted-foreground)]">${sp.latency_ms} ms</span>
                      ${severityBadge(sp.ok ? 'PASS' : 'CRIT', sp.ok ? 'PASS' : 'FAIL')}
                    </div>
                  </div>
                `).join('')}
              </div>
            </section>
          </div>

          <!-- Scientific Integrity, GitHub Moderation & Scheduled Automation (3 cards) -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-[var(--foreground)]">Science &amp; Lean 4 Gate</h3>
                ${severityBadge(OPS_DATA.lean4.status)}
              </div>
              <div class="text-xs space-y-1 tabnum text-[var(--muted-foreground)]">
                <div>Telemetry: <strong class="text-[var(--foreground)]">${esc(OPS_DATA.science.co2_quarter)}</strong> · ${OPS_DATA.science.co2_ppm} ppm CO₂ · +${OPS_DATA.science.dT_5yr_C}°C</div>
                <div>Habitability: <strong class="text-[var(--foreground)]">${OPS_DATA.science.habitability_pct}%</strong> · ${OPS_DATA.science.n_elements} elements · ${OPS_DATA.science.n_alerts} advisories</div>
                <div>Lean 4.14.0: <strong class="text-[var(--foreground)]">${OPS_DATA.lean4.theorem_count}/${OPS_DATA.lean4.theorem_count} theorems · ${OPS_DATA.lean4.sorry_count} sorry · 0 custom axioms</strong></div>
              </div>
              <p class="text-xs text-[var(--muted-foreground)] pt-1 border-t border-[var(--border)] leading-relaxed">${esc(OPS_DATA.lean4.epistemic_note)}</p>
            </section>

            <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-[var(--foreground)]">GitHub Issues &amp; Triage</h3>
                <span class="text-xs px-2.5 py-0.5 rounded-full ${OPS_DATA.github.open_count === 0 ? 'pill-pass' : 'pill-primary'} tabnum">${OPS_DATA.github.open_count} open</span>
              </div>
              <div class="text-xs text-[var(--muted-foreground)] space-y-1">
                <div>Repo: <a href="https://github.com/${esc(OPS_DATA.github.repo)}/issues" target="_blank" rel="noopener noreferrer" class="underline text-[var(--link)]">${esc(OPS_DATA.github.repo)}</a></div>
                <div>Triage audit entries: <strong class="text-[var(--foreground)] tabnum">${fmtInt(OPS_DATA.github.triage_audit_entries)}</strong></div>
                ${OPS_DATA.github.open_issues.length ? `
                  <ul class="pt-1 space-y-1">
                    ${OPS_DATA.github.open_issues.map((iss) => `
                      <li class="truncate"><a href="${esc(iss.url)}" target="_blank" rel="noopener noreferrer" class="underline text-[var(--link)]">#${iss.number}</a> ${esc(iss.title)}</li>
                    `).join('')}
                  </ul>
                ` : '<div class="pt-1 text-[var(--muted-foreground)]">Queue clear — zero unaddressed open issues.</div>'}
              </div>
            </section>

            <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-[var(--foreground)]">Scheduled Automation</h3>
                ${severityBadge('PASS', 'ACTIVE')}
              </div>
              <div class="text-xs text-[var(--muted-foreground)] space-y-1.5">
                <div><strong class="text-[var(--foreground)]">Ops &amp; Issue Triage:</strong> 08:00 &amp; 17:00 PT daily (auto-refreshes this dashboard)</div>
                <div><strong class="text-[var(--foreground)]">Open GHG Data Scout:</strong> 1st of each month, 09:00 PT</div>
                <div><strong class="text-[var(--foreground)]">Quarterly Model &amp; GPU Review:</strong> Jan/Apr/Jul/Oct 18, 09:00 PT</div>
                <div class="pt-1 border-t border-[var(--border)]">Next check: <strong class="text-[var(--foreground)]">${esc(OPS_DATA.next_scheduled_pt)}</strong></div>
              </div>
            </section>
          </div>

          <!-- Collapsible Route Forensics & Filtered Probes Audit Drawer -->
          <details class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
            <summary class="cursor-pointer text-sm font-semibold text-[var(--foreground)] flex items-center justify-between">
              <span>Route Forensics &amp; Filtered Scanner Probe Audit (${state.window})</span>
              <span class="text-xs font-normal text-[var(--muted-foreground)] tabnum">${fmtInt(crWin.partition.probe)} probes filtered</span>
            </summary>
            <div class="mt-3 space-y-3">
              <div class="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs">
                <button data-forensics="routes" class="px-3 py-1.5 rounded-md cursor-pointer ${state.forensicsTab === 'routes' ? 'seg-active font-semibold' : 'text-[var(--muted-foreground)]'}">Top Valid Routes (${crWin.top_routes.length})</button>
                <button data-forensics="probes" class="px-3 py-1.5 rounded-md cursor-pointer ${state.forensicsTab === 'probes' ? 'seg-active font-semibold' : 'text-[var(--muted-foreground)]'}">Filtered Probes (${crWin.top_probes.length})</button>
              </div>
              ${state.forensicsTab === 'routes' ? `
                <div class="overflow-x-auto">
                  <table class="w-full text-xs text-left border-collapse tabnum">
                    <thead>
                      <tr class="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                        <th class="py-2 pr-3 font-medium">Route</th>
                        <th class="py-2 px-2 text-right font-medium">Hits</th>
                        <th class="py-2 px-2 text-right font-medium">2xx/3xx</th>
                        <th class="py-2 px-2 text-right font-medium">4xx</th>
                        <th class="py-2 px-2 text-right font-medium">5xx</th>
                        <th class="py-2 pl-2 text-right font-medium">p95 ms</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[var(--border)]">
                      ${crWin.top_routes.map((r) => `
                        <tr>
                          <td class="py-2 pr-3 font-mono text-[var(--foreground)]">${esc(r.route)}</td>
                          <td class="py-2 px-2 text-right font-semibold">${fmtInt(r.count)}</td>
                          <td class="py-2 px-2 text-right text-[var(--muted-foreground)]">${fmtInt(r.ok)}</td>
                          <td class="py-2 px-2 text-right text-[var(--muted-foreground)]">${fmtInt(r.err_4xx)}</td>
                          <td class="py-2 px-2 text-right ${r.err_5xx > 0 ? 'text-[var(--error)] font-semibold' : 'text-[var(--muted-foreground)]'}">${fmtInt(r.err_5xx)}</td>
                          <td class="py-2 pl-2 text-right">${r.p95_ms} ms</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              ` : `
                <div class="space-y-1.5 text-xs">
                  ${crWin.top_probes.length ? crWin.top_probes.map((pr) => `
                    <div class="flex items-center justify-between py-1.5 border-b border-[var(--border)] last:border-0">
                      <code class="text-[var(--muted-foreground)]">${esc(pr.path)}</code>
                      <span class="font-semibold tabnum">${fmtInt(pr.count)} filtered</span>
                    </div>
                  `).join('') : '<div class="text-[var(--muted-foreground)]">Zero scanner probes in this window.</div>'}
                </div>
              `}
            </div>
          </details>
        </div>
      `;
    }

    function render() {
      const crWin = OPS_DATA.cloud_run.windows[state.window];
      const fsWin = OPS_DATA.firestore.windows[state.window];
      const p = crWin.partition;
      const totalAudience = p.human_pages + p.ai_mcp;
      const humanShare = totalAudience > 0 ? (100 * p.human_pages / totalAudience) : 0;
      const aiShare = totalAudience > 0 ? (100 * p.ai_mcp / totalAudience) : 0;
      const sloPct = p.signal_http > 0 ? ((1 - crWin.error_rate_5xx) * 100).toFixed(2) + '%' : '100.00%';
      const domainsPass = OPS_DATA.probes.domains.filter((d) => d.http_status === 200).length;

      const humanDelta = fmtDelta(p.human_pages, crWin.prev_period.human_pages);
      const aiDelta = fmtDelta(p.ai_mcp, crWin.prev_period.ai_mcp);
      const humanSpark = buildSparkline(crWin.timeline.map((b) => b.human_pages), '--chart-1');
      const aiSpark = buildSparkline(crWin.timeline.map((b) => b.ai_mcp), '--chart-2');
      const health = OPS_DATA.overall_health;

      const tabs = [
        { id: 'overview', label: 'Overview' },
        { id: 'resonance', label: 'Site & Resonance' },
        { id: 'mcp', label: 'MCP & AI Agents' },
        { id: 'health', label: 'System Health' },
      ];

      document.getElementById('app').innerHTML = `
        <!-- Zone 0: Compact Status Masthead & Controls -->
        <header class="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0 space-y-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:var(--primary)"></span>
                <h1 class="text-base font-semibold tracking-tight text-[var(--foreground)]">GAIA Observatory · Ops &amp; Resonance</h1>
                ${severityBadge(health.status)}
              </div>
              <div class="text-xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span>Updated ${esc(OPS_DATA.generated_pt)}</span>
                <span>Next check ${esc(OPS_DATA.next_scheduled_pt)}</span>
                <code class="text-[var(--foreground)]">${esc(OPS_DATA.cloud_run.service.revision)}</code>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <!-- Time Window Segmented Toggle -->
              <div class="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs" role="group" aria-label="Time window">
                ${['24h', '7d', '14d'].map((w) => `
                  <button data-win="${w}" class="min-h-[34px] px-2.5 rounded-md cursor-pointer ${state.window === w ? 'seg-active font-semibold' : 'text-[var(--muted-foreground)]'}">${w}</button>
                `).join('')}
              </div>

              <!-- Noise Guard Toggle -->
              <button data-toggle-probes class="min-h-[36px] px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-medium cursor-pointer flex items-center gap-1.5">
                <span>${state.showProbes ? 'All Logs (+Probes)' : 'Signal Only'}</span>
                <span class="pill-muted px-1.5 py-0.5 rounded text-xs tabnum">${fmtInt(p.probe)} filtered</span>
              </button>

              <!-- Copy Digest -->
              <button data-copy-digest class="min-h-[36px] px-3 rounded-lg text-xs font-medium pill-primary cursor-pointer">
                ${state.copied ? 'Copied ✓' : 'Copy Digest'}
              </button>
            </div>
          </div>

          ${health.status !== 'ALL SYSTEMS NOMINAL' ? `
            <div class="rounded-lg px-3 py-2 text-xs ${health.status === 'INCIDENT' ? 'pill-crit' : 'pill-warn'}">
              <strong>Diagnostic Alert:</strong> ${esc(health.summary)}
            </div>
          ` : ''}
        </header>

        <!-- Zone 1: Executive Pulse Strip (4 Tufte KPI Cards) -->
        <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <!-- KPI 1: Human Site Visits -->
          <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs uppercase tracking-wider text-[var(--muted-foreground)] font-semibold">Human Site Visits</span>
              <span class="px-2 py-0.5 rounded-full text-xs ${humanDelta.cls} tabnum">${esc(humanDelta.text)}</span>
            </div>
            <div class="flex items-end justify-between gap-2">
              <div class="text-3xl font-bold tracking-tight tabnum">${fmtInt(p.human_pages)}</div>
              ${humanSpark}
            </div>
            <div class="text-xs text-[var(--muted-foreground)] tabnum">
              ${fmtInt(p.human_http)} total human HTTP · ${fmtPct(p.human_http, p.raw)} of raw logs
            </div>
          </div>

          <!-- KPI 2: AI / MCP Agent Calls -->
          <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs uppercase tracking-wider text-[var(--muted-foreground)] font-semibold">AI / MCP Calls</span>
              <span class="px-2 py-0.5 rounded-full text-xs ${aiDelta.cls} tabnum">${esc(aiDelta.text)}</span>
            </div>
            <div class="flex items-end justify-between gap-2">
              <div class="text-3xl font-bold tracking-tight tabnum">${fmtInt(p.ai_mcp)}</div>
              ${aiSpark}
            </div>
            <div class="text-xs text-[var(--muted-foreground)] tabnum">
              ${fsWin.mcp_clients.length} client families · Exec share ${fsWin.mcp_execution_share !== null ? (fsWin.mcp_execution_share * 100).toFixed(0) + '%' : '—'}
            </div>
          </div>

          <!-- KPI 3: Human vs AI Balance -->
          <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-2">
            <span class="text-xs uppercase tracking-wider text-[var(--muted-foreground)] font-semibold">Human vs. AI Balance</span>
            <div class="space-y-2 my-1">
              <div class="flex items-center justify-between text-xs tabnum font-semibold">
                <span style="color:var(--chart-1)">Human ${totalAudience > 0 ? humanShare.toFixed(0) + '%' : '—'}</span>
                <span style="color:var(--chart-2)">AI/MCP ${totalAudience > 0 ? aiShare.toFixed(0) + '%' : '—'}</span>
              </div>
              <div class="h-3 w-full rounded-full bar-rail overflow-hidden flex">
                ${totalAudience > 0 ? `
                  <div style="width:${humanShare.toFixed(1)}%; background:var(--chart-1);"></div>
                  <div style="width:${aiShare.toFixed(1)}%; background:var(--chart-2);"></div>
                ` : ''}
              </div>
            </div>
            <div class="text-xs text-[var(--muted-foreground)] tabnum">
              ${fmtInt(p.probe)} probes + ${fmtInt(p.synthetic)} synthetic excluded
            </div>
          </div>

          <!-- KPI 4: Reliability & Scientific Gate -->
          <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col justify-between gap-2">
            <span class="text-xs uppercase tracking-wider text-[var(--muted-foreground)] font-semibold">Reliability &amp; Proof Gate</span>
            <div class="flex items-baseline justify-between gap-2 tabnum">
              <span class="text-3xl font-bold tracking-tight">${sloPct}</span>
              <span class="text-xs font-semibold text-[var(--muted-foreground)]">p95 ${crWin.latency_ms.p95} ms</span>
            </div>
            <div class="flex flex-wrap gap-1.5 text-xs">
              <span class="px-2 py-0.5 rounded-full ${domainsPass === 4 ? 'pill-pass' : 'pill-crit'}">${domainsPass}/4 Domains</span>
              <span class="px-2 py-0.5 rounded-full pill-pass">${esc(OPS_DATA.science.co2_quarter)}</span>
              <span class="px-2 py-0.5 rounded-full ${OPS_DATA.lean4.status === 'PASS' ? 'pill-pass' : 'pill-crit'}">Lean ${OPS_DATA.lean4.theorem_count}/${OPS_DATA.lean4.theorem_count}</span>
            </div>
          </div>
        </section>

        <!-- Tier 3: Focused 4-Tab View Switcher -->
        <nav class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label="Dashboard sections">
          ${tabs.map((t) => `
            <button
              role="tab"
              aria-selected="${state.tab === t.id}"
              data-tab="${t.id}"
              class="min-h-[42px] px-4 rounded-lg border border-[var(--border)] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${state.tab === t.id ? 'tab-active' : 'bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}"
            >${esc(t.label)}</button>
          `).join('')}
        </nav>

        <!-- Active Tab Content -->
        <main class="min-w-0">
          ${state.tab === 'overview' ? renderOverviewTab(crWin, fsWin) : ''}
          ${state.tab === 'resonance' ? renderResonanceTab(crWin, fsWin) : ''}
          ${state.tab === 'mcp' ? renderMcpTab(crWin, fsWin) : ''}
          ${state.tab === 'health' ? renderHealthTab(crWin) : ''}
        </main>

        <!-- Provenance Footer -->
        <footer class="pt-2 pb-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
          <span>Sources: GCP Cloud Run Access Logs (14d) · Firestore Zero-PII Counters · Live 4-Domain TLS/CSP &amp; MCP Probes · Lean 4 Gate · GitHub API</span>
          <span>Auto-refreshed ${esc(OPS_DATA.schedule_label)}</span>
        </footer>
      `;

      bindEvents();
    }

    function bindEvents() {
      document.querySelectorAll('[data-win]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.window = btn.getAttribute('data-win');
          state.hoverIdx = null;
          render();
        });
      });
      document.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.tab = btn.getAttribute('data-tab');
          render();
        });
      });
      document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.tab = btn.getAttribute('data-goto-tab');
          render();
        });
      });
      const probeBtn = document.querySelector('[data-toggle-probes]');
      if (probeBtn) {
        probeBtn.addEventListener('click', () => {
          state.showProbes = !state.showProbes;
          render();
        });
      }
      const copyBtn = document.querySelector('[data-copy-digest]');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(buildDigestMarkdown());
            state.copied = true;
            render();
            setTimeout(() => { state.copied = false; render(); }, 1800);
          } catch {
            // Fallback silent
          }
        });
      }
      document.querySelectorAll('[data-tl-idx]').forEach((rect) => {
        const idx = Number(rect.getAttribute('data-tl-idx'));
        rect.addEventListener('mouseenter', () => {
          if (state.hoverIdx !== idx) { state.hoverIdx = idx; render(); }
        });
        rect.addEventListener('click', () => {
          state.hoverIdx = idx;
          render();
        });
      });
      document.querySelectorAll('[data-el-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const eid = btn.getAttribute('data-el-toggle');
          state.expandedEl = state.expandedEl === eid ? null : eid;
          render();
        });
      });
      document.querySelectorAll('[data-forensics]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.forensicsTab = btn.getAttribute('data-forensics');
          render();
        });
      });
    }

    window.addEventListener('themechange', render);
    render();
  </script>
</body>
</html>
"""


def render_dashboard_html(snapshot: dict) -> str:
    safe_json = json.dumps(snapshot, ensure_ascii=False).replace("</script>", "<\\/script>")
    return HTML_TEMPLATE.replace("__OPS_DATA_JSON__", safe_json)


def main() -> int:
    if not INPUT_JSON.exists():
        print(f"ERROR: Missing telemetry snapshot at {INPUT_JSON}", file=sys.stderr)
        return 1
    snapshot = json.loads(INPUT_JSON.read_text(encoding="utf-8"))
    html = render_dashboard_html(snapshot)
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_HTML
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")
    print(f"Rendered {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
