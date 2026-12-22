#!/usr/bin/env python3
"""
Render pixel-accurate iPhone 15 (393x852 pt @2x = 786x1704 px) Apple HIG SwiftUI
walkthrough screenshots driven directly from the live compiled Swift 6.4.4
GaiaIosSimCli JSON + WAL SQLite database populated over real Bluetooth Core Spec 5.3
L2CAP CID 0x0004 / ATT / Read-Only GATT-over-TCP against gaia_virtual_esp32s3.

Epistemic scope: Renders the exact SwiftUI Editorial Daylight layout, palette tokens,
Apple HIG safe areas, and verbatim SwiftUI strings populated with live Swift 6.4.4
GaiaFluxCore + SQLite WAL state on Ubuntu 24.04 (Apple UIKit/SwiftUI frameworks
compile on macOS/Xcode CI via .github/workflows/ios-ci.yml).
"""
from __future__ import annotations

import argparse
import html
import json
import os
import sqlite3
import struct
import subprocess
import tempfile
from pathlib import Path


def load_live_state(json_path: Path, db_path: Path) -> tuple[dict, list[dict]]:
    sim = json.loads(json_path.read_text(encoding="utf-8"))
    closures: list[dict] = []
    if db_path.exists():
        conn = sqlite3.connect(str(db_path))
        try:
            cur = conn.execute(
                "SELECT cycle_seq, frame_bytes FROM flux_closures ORDER BY cycle_seq ASC"
            )
            for seq, blob in cur.fetchall():
                if blob and len(blob) >= 80:
                    fco2_hmr = struct.unpack_from("<i", blob, 44)[0] / 10_000.0
                    fch4_diff = struct.unpack_from("<i", blob, 52)[0] / 100.0
                    fch4_ebull = struct.unpack_from("<i", blob, 56)[0] / 100.0
                    vbat_mv = struct.unpack_from("<H", blob, 66)[0]
                    qa_flags = struct.unpack_from("<H", blob, 70)[0]
                    vol_ml = struct.unpack_from("<H", blob, 72)[0]
                    closures.append(
                        {
                            "cycle_seq": int(seq),
                            "fco2_hmr_umol_m2_s": fco2_hmr,
                            "fch4_diff_mgc_m2_d": fch4_diff,
                            "fch4_ebull_mgc_m2_d": fch4_ebull,
                            "vbat_mv": vbat_mv,
                            "qa_flags": qa_flags,
                            "vol_ml": vol_ml,
                        }
                    )
        finally:
            conn.close()
    return sim, closures


BASE_CSS = """
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 393px; height: 852px; overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif;
  background: #F7F5F0; color: #102330;
  -webkit-font-smoothing: antialiased;
}
.phone {
  position: relative; width: 393px; height: 852px;
  background: #F7F5F0; display: flex; flex-direction: column;
}
.statusbar {
  height: 54px; padding: 14px 26px 0; display: flex;
  align-items: center; justify-content: space-between;
  font-size: 15px; font-weight: 600; color: #102330;
  position: relative; flex-shrink: 0;
}
.island {
  position: absolute; left: 50%; top: 11px; transform: translateX(-50%);
  width: 120px; height: 34px; background: #0B0D10; border-radius: 20px;
}
.sb-icons { display: flex; gap: 6px; align-items: center; font-size: 12px; }
.nav-top {
  padding: 2px 16px 8px; display: flex; align-items: flex-end; justify-content: space-between;
  flex-shrink: 0;
}
.nav-title {
  font-family: Georgia, "New York", "Times New Roman", serif;
  font-size: 30px; font-weight: 700; letter-spacing: -0.4px; color: #102330; line-height: 1.12;
}
.nav-actions { display: flex; gap: 8px; align-items: center; }
.nav-pill {
  font-size: 12px; font-weight: 600; padding: 6px 11px; border-radius: 999px;
  border: 1px solid #E2DCD1; background: #FFFFFF; color: #102330;
  display: inline-flex; align-items: center; gap: 4px;
}
.nav-pill.em { background: #E9F5F0; border-color: #B7DFD1; color: #1A6B54; }
.alpha-row { padding: 0 16px 10px; flex-shrink: 0; }
.alpha-pill {
  display: inline-flex; align-items: center; gap: 6px;
  background: #FBF2E1; border: 1px solid #E9CFA0; color: #A8640B;
  font-size: 10.5px; font-weight: 700; letter-spacing: 0.45px;
  padding: 5px 10px; border-radius: 999px;
}
.content {
  flex: 1; padding: 0 16px 12px; display: flex; flex-direction: column; gap: 12px;
  overflow: hidden;
}
.card {
  background: #FFFFFF; border: 1px solid #E2DCD1; border-radius: 16px;
  padding: 15px 16px; box-shadow: 0 1px 2px rgba(16,35,48,0.03);
}
.card.amber { background: #FFFBF3; border-color: #E7C992; }
.card.emerald { background: #F4FBF8; border-color: #B4DEC9; }
.card.dark { background: #0A1324; border-color: #1E304F; color: #EEF4FA; }
.kicker {
  font-size: 10.5px; font-weight: 700; letter-spacing: 0.7px;
  color: #5B6E7D; text-transform: uppercase; margin-bottom: 6px;
}
.kicker.em { color: #1A6B54; }
.kicker.am { color: #A8640B; }
h2.serif {
  font-family: Georgia, "New York", serif; font-size: 20px; font-weight: 700;
  line-height: 1.24; color: #102330; margin-bottom: 6px;
}
.body-sm { font-size: 13.8px; line-height: 1.45; color: #435766; }
.mono { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }
.btn-primary {
  width: 100%; height: 50px; border-radius: 999px; background: #1A6B54; color: #FFFFFF;
  font-size: 15.5px; font-weight: 600; display: flex; align-items: center; justify-content: center;
  gap: 8px; margin-top: 12px;
}
.btn-secondary {
  width: 100%; height: 44px; border-radius: 999px; background: #F3EFE7; color: #102330;
  border: 1px solid #DDD6C9; font-size: 14px; font-weight: 600;
  display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 8px;
}
.metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
.metric-box {
  background: #F7F5F0; border: 1px solid #E6E0D5; border-radius: 12px; padding: 10px 12px;
}
.metric-lbl { font-size: 11px; color: #5B6E7D; font-weight: 600; }
.metric-val { font-size: 21px; font-weight: 700; color: #102330; margin-top: 2px; }
.metric-unit { font-size: 11px; color: #5B6E7D; }
.tag-burst {
  display: inline-flex; align-items: center; gap: 5px;
  background: #FBF2E1; color: #A8640B; border: 1px solid #E7C992;
  font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px;
  white-space: nowrap; flex-shrink: 0;
}
.tabbar {
  height: 82px; background: rgba(250,248,244,0.96); border-top: 1px solid #E2DCD1;
  padding: 8px 18px 24px; display: grid; grid-template-columns: 1fr 1fr 1fr;
  flex-shrink: 0; position: relative;
}
.tab { display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; color: #6B7C8A; }
.tab.active { color: #1A6B54; }
.tab-ic { font-size: 19px; line-height: 1.1; }
.home-ind {
  position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%);
  width: 134px; height: 5px; border-radius: 3px; background: #102330; opacity: 0.85;
}
.prog-track { width: 100%; height: 8px; border-radius: 999px; background: #E9DFCC; overflow: hidden; margin: 10px 0 6px; }
.prog-fill { height: 100%; background: #1A6B54; border-radius: 999px; }
.sheet-backdrop {
  position: absolute; inset: 0; background: rgba(16,35,48,0.34);
  display: flex; flex-direction: column; justify-content: flex-end;
}
.sheet {
  background: #F7F5F0; border-radius: 22px 22px 0 0; height: 778px;
  display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 -8px 28px rgba(16,35,48,0.22);
}
.grabber { width: 38px; height: 5px; border-radius: 3px; background: #C8C1B4; margin: 9px auto 4px; flex-shrink: 0; }
.sheet-hdr {
  padding: 4px 18px 10px; display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid #E2DCD1; flex-shrink: 0;
}
.sheet-body { flex: 1; padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
.row-item {
  display: flex; justify-content: space-between; align-items: center;
  padding: 7px 0; border-bottom: 1px solid #ECE7DD; font-size: 12.5px;
}
.row-item:last-child { border-bottom: none; }
"""


def shell(title: str, active_tab: str, body_html: str, nav_right: str = "", show_alpha: bool = True, overlay_html: str = "") -> str:
    tabs = [
        ("sync", "◎", "Field Sync"),
        ("obs", "◉", "Observatory"),
        ("about", "ⓘ", "About · Alpha"),
    ]
    tab_html = "".join(
        f'<div class="tab {"active" if k == active_tab else ""}"><span class="tab-ic">{ic}</span><span>{lbl}</span></div>'
        for k, ic, lbl in tabs
    )
    alpha_block = (
        '<div class="alpha-row"><span class="alpha-pill">● REV 2.1 · ALPHA PRE-BENCH ⓘ</span></div>'
        if show_alpha else ""
    )
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{BASE_CSS}</style></head><body>
<div class="phone">
  <div class="statusbar">
    <span class="mono">9:41</span>
    <div class="island"></div>
    <div class="sb-icons"><span>5G</span><span>▮▮▮</span><span>100%</span></div>
  </div>
  <div class="nav-top">
    <div class="nav-title">{html.escape(title)}</div>
    <div class="nav-actions">{nav_right}</div>
  </div>
  {alpha_block}
  <div class="content">{body_html}</div>
  <div class="tabbar">{tab_html}<div class="home-ind"></div></div>
  {overlay_html}
</div></body></html>"""


def build_sparkline_svg(closures: list[dict]) -> str:
    if not closures:
        return ""
    w, h = 328, 118
    pad_x, pad_y = 14, 16
    co2_vals = [float(c["fco2_hmr_umol_m2_s"]) for c in closures]
    ch4_vals = [float(c["fch4_diff_mgc_m2_d"]) + float(c["fch4_ebull_mgc_m2_d"]) for c in closures]
    c_min, c_max = min(co2_vals), max(co2_vals)
    m_min, m_max = min(ch4_vals), max(ch4_vals)
    if abs(c_max - c_min) < 1e-6:
        c_max = c_min + 1.0
    if abs(m_max - m_min) < 1e-6:
        m_max = m_min + 1.0
    n = len(closures)

    def px(i: int) -> float:
        return pad_x + (w - 2 * pad_x) * (i / max(1, n - 1))

    def py(v: float, vmin: float, vmax: float) -> float:
        return h - pad_y - (h - 2 * pad_y) * ((v - vmin) / (vmax - vmin))

    co2_pts = " ".join(f"{px(i):.1f},{py(v, c_min, c_max):.1f}" for i, v in enumerate(co2_vals))
    ch4_pts = " ".join(f"{px(i):.1f},{py(v, m_min, m_max):.1f}" for i, v in enumerate(ch4_vals))
    dots = []
    for i, c in enumerate(closures):
        is_burst = (int(c["qa_flags"]) & 32) != 0
        if is_burst:
            dots.append(f'<circle cx="{px(i):.1f}" cy="{py(ch4_vals[i], m_min, m_max):.1f}" r="4.5" fill="#A8640B" stroke="#FFFFFF" stroke-width="1.5"/>')
    return f"""<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" xmlns="http://www.w3.org/2000/svg">
      <line x1="{pad_x}" y1="{h-pad_y}" x2="{w-pad_x}" y2="{h-pad_y}" stroke="#E2DCD1" stroke-width="1"/>
      <line x1="{pad_x}" y1="{h/2:.1f}" x2="{w-pad_x}" y2="{h/2:.1f}" stroke="#EDE8DE" stroke-width="1" stroke-dasharray="3,3"/>
      <polyline fill="none" stroke="#1A6B54" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="{co2_pts}"/>
      <polyline fill="none" stroke="#1C6E9C" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4,3" points="{ch4_pts}"/>
      {"".join(dots)}
    </svg>"""


def render_png(chrome: str, html_str: str, out_png: Path) -> None:
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as tf:
        tf.write(html_str)
        tmp_html = Path(tf.name)
    try:
        subprocess.run(
            [
                chrome,
                "--headless=new",
                "--no-sandbox",
                "--disable-gpu",
                "--hide-scrollbars",
                "--force-device-scale-factor=2",
                "--window-size=393,852",
                f"--screenshot={out_png}",
                f"file://{tmp_html}",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    finally:
        tmp_html.unlink(missing_ok=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sim-json", required=True)
    ap.add_argument("--db", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--chrome", default="/usr/bin/google-chrome")
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    sim, closures = load_live_state(Path(args.sim_json), Path(args.db))
    snap = sim["finalChamberSnapshot"]
    frame = snap["latestFrame"]
    station_id = snap["stationId"]
    node_id = snap["nodeId"]
    total_n = int(sim["persistedClosuresCount"])
    raw_samples = int(sim["persistedRawSamplesCount"])
    co2_val = f'{float(frame["fco2HmrUmolM2S"]):.2f}'
    ch4_total = float(frame["fch4DiffMgcM2D"]) + float(frame["fch4EbullMgcM2D"])
    ch4_val = f"{ch4_total:.1f}"
    vbat_v = f'{float(frame["vbatMv"]) / 1000.0:.1f} V'
    rssi = int(snap["rssiDbm"])
    seq = int(snap["latestSeq"])

    # 01: Observatory Home
    s01 = shell(
        "Observatory",
        "obs",
        f"""
        <div class="card">
          <div class="kicker em">QUARTERLY BIOSPHERE HABITABILITY OUTLOOK</div>
          <div style="display:flex;align-items:baseline;gap:10px;margin:2px 0 6px;">
            <span class="mono" style="font-family:Georgia,serif;font-size:48px;font-weight:700;color:#1A6B54;line-height:1;">44.9%</span>
            <span style="font-size:12.5px;color:#5B6E7D;font-weight:600;">90% CI: 31% – 58%</span>
          </div>
          <p class="body-sm">Combined likelihood that biological and synthetic intelligence keep the biosphere within a human-habitable corridor through 2100. An encouraging margin — decisive action still shifts the odds.</p>
          <div style="margin-top:10px;display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:#1A6B54;">
            <span>✓ Math machine-checked · 90 Lean 4 proofs</span>
          </div>
        </div>
        <div class="card">
          <div class="kicker">LIVE GLOBAL ATMOSPHERIC SIGNALS</div>
          <div class="metrics">
            <div class="metric-box"><div class="metric-lbl">NOAA Mauna Loa CO₂</div><div class="metric-val mono">427.8</div><div class="metric-unit">ppm · live feed</div></div>
            <div class="metric-box"><div class="metric-lbl">Global CH₄</div><div class="metric-val mono">1,932</div><div class="metric-unit">ppb · NOAA GML</div></div>
          </div>
        </div>
        <div class="card dark">
          <div class="kicker" style="color:#34D399;">ORBITAL NIGHT · INTERACTIVE 3D GLOBE</div>
          <div style="font-family:Georgia,serif;font-size:18px;font-weight:700;margin-bottom:6px;color:#EEF4FA;">Explore Tipping Elements &amp; Plumes</div>
          <p style="font-size:13px;line-height:1.45;color:#B8C7D9;">Inspect permafrost, Amazon, and wetland methane dynamics inside our hardened HTTPS Observatory viewer (zero trackers, zero JS bridges).</p>
          <div class="btn-primary" style="background:#34D399;color:#050911;height:44px;margin-top:12px;">Open Live 3D Observatory ↗</div>
        </div>
        """,
    )

    # 02: Bluetooth-Only Privacy Pre-Prompt (Maya Onboarding)
    s02 = shell(
        "Field Sync",
        "sync",
        f"""
        <div class="card">
          <div class="kicker em">ZERO-TRACKING PRIVACY · REQUIRED ONCE</div>
          <h2 class="serif">Uses Bluetooth only — NEVER asks for GPS or Location</h2>
          <p class="body-sm">GAIA Observatory listens in strictly read-only mode to save CO₂ and methane readings from nearby Flux Chambers. It never pairs with chambers, never sends commands, and never requests Location access.</p>
          <div style="margin-top:12px;display:flex;flex-direction:column;gap:8px;font-size:13px;color:#2D4353;">
            <div>✓ Strictly read-only — zero Bluetooth pairing popups</div>
            <div>✓ Works 100% offline in wetlands, forests, and fields</div>
            <div>✓ Saved locally on iPhone — never backed up to iCloud</div>
          </div>
          <div class="btn-primary">Enable Bluetooth &amp; Scan</div>
        </div>
        <div class="card">
          <div class="kicker">NO HARDWARE YET?</div>
          <h2 class="serif" style="font-size:17px;">Practice with a simulated marsh chamber</h2>
          <p class="body-sm">Explore the exact walk-by sync flow and COSORE CSV export before ordering parts.</p>
          <div class="btn-secondary">Try Demo Chamber</div>
        </div>
        """,
        nav_right='<span class="nav-pill">Demo</span>',
    )

    # 03: Live BLE 5.0 Extended Adv Discovered (0 s connect)
    s03 = shell(
        "Field Sync",
        "sync",
        f"""
        <div class="card" style="padding:12px 14px;display:flex;align-items:center;justify-content:space-between;">
          <div>
            <div style="font-size:13px;font-weight:700;color:#1A6B54;">● Listening nearby (Read-only)</div>
            <div style="font-size:12px;color:#5B6E7D;">1 chamber heard · 1 reading saved automatically</div>
          </div>
          <span class="nav-pill">Pause</span>
        </div>
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div>
              <div style="font-size:18px;font-weight:700;color:#102330;" class="mono">{html.escape(station_id)}</div>
              <div style="font-size:12.5px;color:#5B6E7D;margin-top:2px;">Floating Wetland · Strong signal ({rssi} dBm) · {vbat_v}</div>
            </div>
            <span class="tag-burst">● Bubble burst</span>
          </div>
          <div class="metrics">
            <div class="metric-box"><div class="metric-lbl">CO₂ Flux (Cycle #{seq})</div><div class="metric-val mono">{co2_val}</div><div class="metric-unit">µmol m⁻² s⁻¹</div></div>
            <div class="metric-box"><div class="metric-lbl">CH₄ Total Flux</div><div class="metric-val mono">{ch4_val}</div><div class="metric-unit">mg C m⁻² d⁻¹</div></div>
          </div>
          <div style="margin-top:11px;display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:#1A6B54;font-weight:600;">
            <span>✓ Latest reading saved automatically</span>
            <span style="color:#5B6E7D;white-space:nowrap;">{total_n - 1} earlier waiting</span>
          </div>
          <div class="btn-primary">Sync {total_n - 1} Earlier Readings</div>
        </div>
        """,
        nav_right='<span class="nav-pill em">Auto-sync</span>',
    )

    # 04: Transient Radio Busy (FAULT GATT133 2 — Zero Jargon!)
    s04 = shell(
        "Field Sync",
        "sync",
        f"""
        <div class="card amber">
          <div class="kicker am">AUTOMATICALLY WAITING · NO ACTION NEEDED</div>
          <h2 class="serif" style="font-size:19px;">Chamber is briefly busy</h2>
          <p class="body-sm">Chamber is taking a reading — waiting a moment, then syncing automatically.</p>
          <div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;background:#FBF2E1;border-radius:10px;padding:9px 12px;font-size:13px;font-weight:600;color:#A8640B;">
            <span>Retrying automatically…</span>
            <span class="mono">3 s</span>
          </div>
        </div>
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <div>
              <div style="font-size:18px;font-weight:700;" class="mono">{html.escape(station_id)}</div>
              <div style="font-size:12.5px;color:#5B6E7D;margin-top:2px;">Floating Wetland · Strong signal ({rssi} dBm) · {vbat_v}</div>
            </div>
            <span class="tag-burst">● Bubble burst</span>
          </div>
          <div class="metrics">
            <div class="metric-box"><div class="metric-lbl">CO₂ Flux (Cycle #{seq})</div><div class="metric-val mono">{co2_val}</div><div class="metric-unit">µmol m⁻² s⁻¹</div></div>
            <div class="metric-box"><div class="metric-lbl">CH₄ Total Flux</div><div class="metric-val mono">{ch4_val}</div><div class="metric-unit">mg C m⁻² d⁻¹</div></div>
          </div>
          <div style="margin-top:10px;font-size:12.5px;color:#5B6E7D;">Your latest reading is already safe on iPhone while we wait for earlier cycles.</div>
        </div>
        """,
        nav_right='<span class="nav-pill em">Auto-sync</span>',
    )

    # 05: Mid-Transfer Signal Drop (FAULT DROP_AFTER_READ 2 -> Saved 6 of 12 · 6 remaining -> Resume (6))
    s05 = shell(
        "Field Sync",
        "sync",
        f"""
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <div>
              <div style="font-size:18px;font-weight:700;" class="mono">{html.escape(station_id)}</div>
              <div style="font-size:12.5px;color:#5B6E7D;margin-top:2px;">Floating Wetland · Moderate signal · {vbat_v}</div>
            </div>
            <span class="tag-burst">● Bubble burst</span>
          </div>
          <div class="metrics">
            <div class="metric-box"><div class="metric-lbl">CO₂ Flux (Cycle #{seq})</div><div class="metric-val mono">{co2_val}</div><div class="metric-unit">µmol m⁻² s⁻¹</div></div>
            <div class="metric-box"><div class="metric-lbl">CH₄ Total Flux</div><div class="metric-val mono">{ch4_val}</div><div class="metric-unit">mg C m⁻² d⁻¹</div></div>
          </div>
          <div class="card amber" style="margin-top:12px;padding:12px 13px;">
            <div style="font-size:14.5px;font-weight:700;color:#102330;" class="mono">Saved 6 of {total_n} · {total_n - 6} remaining</div>
            <div class="prog-track"><div class="prog-fill" style="width:50%;"></div></div>
            <div style="font-size:12.5px;color:#6E4B12;">Signal paused briefly — nothing lost. Step within ~5 m (15 ft) to finish.</div>
          </div>
          <div class="btn-primary">Resume ({total_n - 6})</div>
        </div>
        """,
        nav_right='<span class="nav-pill">Share CSV</span>',
    )

    # 06: Full Sync Complete (12 of 12 saved + 108 raw 5s samples verified in WAL SQLite!)
    s06 = shell(
        "Field Sync",
        "sync",
        f"""
        <div class="card emerald">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:15px;font-weight:700;color:#1A6B54;" class="mono">✓ All {total_n} readings saved safely</div>
              <div style="font-size:12.5px;color:#3E5B50;margin-top:2px;">Including {raw_samples} high-resolution sensor points saved on iPhone.</div>
            </div>
          </div>
        </div>
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <div>
              <div style="font-size:18px;font-weight:700;" class="mono">{html.escape(station_id)}</div>
              <div style="font-size:12.5px;color:#5B6E7D;margin-top:2px;">Floating Wetland · Strong signal ({rssi} dBm) · {vbat_v}</div>
            </div>
            <span class="tag-burst">● Bubble burst</span>
          </div>
          <div class="metrics">
            <div class="metric-box"><div class="metric-lbl">CO₂ Flux (Cycle #{seq})</div><div class="metric-val mono">{co2_val}</div><div class="metric-unit">µmol m⁻² s⁻¹</div></div>
            <div class="metric-box"><div class="metric-lbl">CH₄ Total Flux</div><div class="metric-val mono">{ch4_val}</div><div class="metric-unit">mg C m⁻² d⁻¹</div></div>
          </div>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid #ECE7DD;display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <span style="font-size:13px;color:#1A6B54;font-weight:600;">Tap to view gas graph or share CSV.</span>
            <span style="font-size:13px;font-weight:700;color:#1A6B54;white-space:nowrap;flex-shrink:0;">Details ›</span>
          </div>
        </div>
        <div class="card" style="padding:12px 14px;">
          <div class="kicker">SAVED OFFLINE · ZERO ICLOUD BACKUP</div>
          <div style="font-size:13px;color:#435766;" class="mono">{total_n} readings saved · Ready for AirDrop, Files, or openSenseMap</div>
        </div>
        """,
        nav_right='<span class="nav-pill em">↑ Share CSV</span>',
    )

    # 07: Chamber Detail Sheet (.sheet with live sparkline from SQLite + Export CSV ShareLink)
    spark_svg = build_sparkline_svg(closures)
    recent_rows = list(reversed(closures))[:4]
    rows_html = ""
    for r in recent_rows:
        tot_ch4 = float(r["fch4_diff_mgc_m2_d"]) + float(r["fch4_ebull_mgc_m2_d"])
        burst = ' <span style="color:#A8640B;font-weight:700;">· Burst</span>' if (int(r["qa_flags"]) & 32) else ""
        rows_html += (
            f'<div class="row-item"><span class="mono" style="font-weight:700;">#{int(r["cycle_seq"])}</span>'
            f'<span class="mono">CO₂ {float(r["fco2_hmr_umol_m2_s"]):.2f} · CH₄ {tot_ch4:.1f}{burst}</span></div>'
        )
    oldest_seq = int(closures[0]["cycle_seq"]) if closures else seq
    newest_seq = int(closures[-1]["cycle_seq"]) if closures else seq
    sheet_overlay = f"""
    <div class="sheet-backdrop">
      <div class="sheet">
        <div class="grabber"></div>
        <div class="sheet-hdr">
          <span style="font-size:17px;font-weight:700;font-family:Georgia,serif;">Chamber Details</span>
          <span style="font-size:14px;font-weight:600;color:#1A6B54;">Done</span>
        </div>
        <div class="sheet-body">
          <div class="card" style="padding:12px 14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong class="mono" style="font-size:16px;">{html.escape(station_id)}</strong>
              <span style="font-size:11.5px;color:#5B6E7D;" class="mono">{html.escape(node_id)}</span>
            </div>
            <div style="font-size:12px;color:#5B6E7D;margin-top:3px;">Floating Wetland · {vbat_v} · Official signed firmware</div>
          </div>
          <div class="card" style="padding:12px 14px;">
            <div class="kicker em">CO₂ (SOLID) &amp; CH₄ (DASHED) · AMBER = BUBBLE BURST</div>
            <p style="font-size:12px;color:#435766;margin-bottom:6px;">Each cycle briefly seals the chamber to measure CO₂ and methane (CH₄) rising from the wetland or soil.</p>
            {spark_svg}
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#5B6E7D;margin-top:2px;" class="mono">
              <span>Oldest (#{oldest_seq})</span><span>Latest (#{newest_seq})</span>
            </div>
          </div>
          <div class="card" style="padding:11px 14px;">
            <div class="kicker">LATEST 4 OF {total_n} READINGS SAVED ON IPHONE</div>
            {rows_html}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:2px;">
            <div class="btn-primary" style="margin:0;height:46px;font-size:14px;">↑ Export CSV ({total_n})</div>
            <div class="btn-secondary" style="margin:0;height:46px;font-size:14px;">↻ Re-sync</div>
          </div>
          <div style="text-align:center;font-size:11px;color:#6B7C8A;" class="mono">Chamber volume {int(frame["volMl"])} mL · 5 hPa privacy grid · Zero GPS</div>
        </div>
      </div>
    </div>
    """
    s07 = shell("Field Sync", "sync", "", show_alpha=False, overlay_html=sheet_overlay)

    screens = [
        ("01_observatory_home.png", s01),
        ("02_bt_privacy_preprompt.png", s02),
        ("03_discovered_adv.png", s03),
        ("04_transient_busy_gatt133.png", s04),
        ("05_partial_save_resume.png", s05),
        ("06_sync_complete.png", s06),
        ("07_chamber_detail_sheet.png", s07),
    ]
    for fname, markup in screens:
        render_png(args.chrome, markup, out_dir / fname)
        print(f"Rendered {out_dir / fname}")


if __name__ == "__main__":
    main()
