"""
GAIA-Tipping Engine: FastAPI Backend, Real-Time Alerting & On-Demand 3D Dispersion API.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from xml.sax.saxutils import escape

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import numpy as np

from ..benchmarks.validate import BENCHMARK_PATH, run_comparative_benchmarks
from ..data.catalog import CATALOG_BY_ID
from ..data.ingest import CACHE_DIR
from ..engine.atmosphere import CoupledAtmosphereClimateModel, make_baseline_state
from ..engine.dispersion import SphericalDispersionSimulator
from ..engine.pipeline import GLOBAL_STATE_PATH, run_full_global_analysis

SUBS_PATH = CACHE_DIR / "alert_subscriptions.json"
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"

app = FastAPI(
    title="GAIA-Tipping Engine API",
    description="Global Multi-GHG Tipping-Point Forecasting (GAIA-HSMC), 3D Dispersion & Climate Impact Alerting",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _load_state() -> Dict[str, Any]:
    if not GLOBAL_STATE_PATH.exists():
        return run_full_global_analysis(force_refresh=False, n_particles=800, compute_dispersion=True)
    return json.loads(GLOBAL_STATE_PATH.read_text(encoding="utf-8"))


def _load_benchmarks() -> Dict[str, Any]:
    if not BENCHMARK_PATH.exists():
        return run_comparative_benchmarks(n_trials_per_scenario=12)
    return json.loads(BENCHMARK_PATH.read_text(encoding="utf-8"))


class CustomReleaseRequest(BaseModel):
    element_id: Optional[str] = None
    source_lat: float = Field(default=68.5, ge=-89.0, le=89.0)
    source_lon: float = Field(default=145.0, ge=-180.0, le=180.0)
    gas: str = Field(default="CH4", pattern="^(CO2|CH4|N2O)$")
    multiplier: float = Field(default=1.0, ge=0.2, le=5.0)
    start_quarter: int = Field(default=3, ge=1, le=4)


class AlertSubscription(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    webhook_url: Optional[str] = None
    min_tier: str = Field(default="WARNING", pattern="^(WATCH|ADVISORY|WARNING|CRITICAL)$")
    min_certainty: float = Field(default=0.50, ge=0.0, le=1.0)
    element_ids: List[str] = Field(default_factory=list)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    state = _load_state()
    return {
        "status": "ok",
        "engine_version": state.get("engine_version", "GAIA-HSMC v1.0"),
        "generated_utc": state.get("generated_utc"),
        "manifest": state.get("manifest"),
        "n_elements": len(state.get("elements", [])),
        "n_alerts": len(state.get("alerts", [])),
    }


@app.get("/api/global-state")
def get_global_state() -> Dict[str, Any]:
    return _load_state()


@app.get("/api/benchmarks")
def get_benchmarks() -> Dict[str, Any]:
    return _load_benchmarks()


@app.get("/api/alerts")
def get_alerts(min_certainty: float = 0.0) -> Dict[str, Any]:
    state = _load_state()
    alerts = [a for a in state.get("alerts", []) if a.get("certainty_score", 0.0) >= min_certainty]
    return {
        "generated_utc": state.get("generated_utc"),
        "count": len(alerts),
        "alerts": alerts,
    }


@app.get("/api/alerts/rss")
def get_alerts_rss() -> Response:
    state = _load_state()
    alerts = state.get("alerts", [])
    items_xml = []
    for a in alerts:
        items_xml.append(
            f"""    <item>
      <title>{escape(a['headline'])}</title>
      <guid isPermaLink="false">{escape(a['alert_id'])}</guid>
      <pubDate>{escape(a['issued_utc'])}</pubDate>
      <category>{escape(a['tier'])}</category>
      <description>{escape(a['summary'])}</description>
    </item>"""
        )
    rss = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>GAIA-Tipping Engine Global GHG Tipping Alerts</title>
    <link>https://gaia-tipping.local/</link>
    <description>High-certainty quarterly environmental GHG tipping-point alerts with 3D dispersion and temperature projections.</description>
    <lastBuildDate>{escape(state.get('generated_utc', datetime.now(timezone.utc).isoformat()))}</lastBuildDate>
{chr(10).join(items_xml)}
  </channel>
</rss>"""
    return Response(content=rss, media_type="application/rss+xml")


@app.post("/api/alerts/subscribe")
def subscribe_alert(sub: AlertSubscription) -> Dict[str, Any]:
    subs = json.loads(SUBS_PATH.read_text(encoding="utf-8")) if SUBS_PATH.exists() else []
    record = {
        "id": f"sub-{len(subs) + 1:04d}",
        "created_utc": datetime.now(timezone.utc).isoformat(),
        **sub.model_dump(),
    }
    subs.append(record)
    SUBS_PATH.write_text(json.dumps(subs, indent=2), encoding="utf-8")
    return {"status": "subscribed", "subscription": record, "total_subscriptions": len(subs)}


@app.post("/api/simulate/release")
def simulate_custom_release(req: CustomReleaseRequest) -> Dict[str, Any]:
    """Run on-demand 3D spherical dispersion + coupled IPCC AR6 temperature impact."""
    state = _load_state()
    manifest = state["manifest"]
    base_state = make_baseline_state(
        year=2026.75,
        co2_ppm=manifest["latest_co2_gl_ppm"],
        ch4_ppb=manifest["latest_ch4_gl_ppb"],
        n2o_ppb=manifest["latest_n2o_gl_ppb"],
        dT_K=manifest["latest_global_dT_pi_C"],
    )

    if req.element_id:
        el = CATALOG_BY_ID.get(req.element_id)
        if not el:
            raise HTTPException(status_code=404, detail=f"Unknown element_id: {req.element_id}")
        lat, lon = el["center_lat"], el["center_lon"]
        pk = el["peak_release"]
        gas = req.gas or el["primary_gas"]
        co2_yr = pk["Gt_CO2_yr"] * req.multiplier
        ch4_yr = pk["Mt_CH4_yr"] * req.multiplier
        n2o_yr = pk["Mt_N2O_yr"] * req.multiplier
        ancient = el["ch4_is_ancient_carbon"]
    else:
        lat, lon, gas = req.source_lat, req.source_lon, req.gas
        co2_yr = (2.0 * req.multiplier) if gas == "CO2" else 0.2
        ch4_yr = (35.0 * req.multiplier) if gas == "CH4" else 2.0
        n2o_yr = (2.0 * req.multiplier) if gas == "N2O" else 0.05
        ancient = True

    # 3D spherical dispersion
    mass_kg = (
        co2_yr * 0.45 * 1e12 if gas == "CO2"
        else ch4_yr * 0.45 * 1e9 if gas == "CH4"
        else n2o_yr * 0.45 * 1e9
    )
    q_start = {1: 0.05, 2: 0.30, 3: 0.55, 4: 0.80}[req.start_quarter]
    disp = SphericalDispersionSimulator(seed=777).simulate_release(
        source_lat=lat,
        source_lon=lon,
        gas=gas,
        release_mass_kg=mass_kg,
        start_yr_frac=q_start,
        total_days=365,
        n_puffs=220,
        release_days=91.31,
        snapshot_days=(3, 7, 14, 30, 60, 120, 180, 365),
        grid_nlat=36,
        grid_nlon=72,
    )

    # 50-year coupled climate impact
    t = np.arange(200, dtype=np.float64) * 0.25
    shape = (1.0 - np.exp(-t / 2.5)) * np.exp(-np.maximum(0.0, t - 4.0) / 45.0)
    shape /= max(float(np.max(shape)), 1e-6)
    cm = CoupledAtmosphereClimateModel(dt_yr=0.25)
    imp = cm.simulate_tipping_impact(
        base_state,
        co2_yr * shape,
        ch4_yr * shape,
        n2o_yr * shape,
        ch4_is_ancient_carbon=ancient,
    )
    yr_idx = np.arange(3, len(imp["years"]), 4)
    return {
        "dispersion": disp,
        "climate_impact": {
            "horizons_yr": [int(i + 1) for i in range(len(yr_idx))],
            "delta_co2_ppm": np.round(imp["delta_co2_ppm"][yr_idx], 3).tolist(),
            "delta_ch4_ppb": np.round(imp["delta_ch4_ppb"][yr_idx], 2).tolist(),
            "delta_n2o_ppb": np.round(imp["delta_n2o_ppb"][yr_idx], 3).tolist(),
            "delta_erf_Wm2": np.round(imp["delta_erf_Wm2"][yr_idx], 4).tolist(),
            "delta_T_global_C": np.round(imp["delta_T_K"][yr_idx], 4).tolist(),
            "delta_T_arctic_C": np.round(imp["delta_T_arctic_K"][yr_idx], 4).tolist(),
        },
    }


@app.post("/api/refresh")
def refresh_online_data() -> Dict[str, Any]:
    """Re-fetch latest NOAA GML / NASA GISTEMP / NASA POWER data and re-assimilate via GAIA-HSMC."""
    state = run_full_global_analysis(force_refresh=True, n_particles=800, compute_dispersion=True)
    return {
        "status": "refreshed",
        "generated_utc": state["generated_utc"],
        "manifest": state["manifest"],
        "n_alerts": len(state["alerts"]),
    }


if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
