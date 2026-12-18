"""
GAIA-Tipping Engine v2.0: End-to-End Scientific Orchestrator & Alerting Pipeline.

Combines:
  - Live observational ingestion (NOAA GML CO2/CH4/N2O/SF6, NASA GISTEMP v4,
    NASA POWER MERRA-2 multi-point spatial biome ensembles — complete 3-month quarters only)
  - GAIA-HSMC v2.0 online Bayesian SMC regional onset / regime-shift hazard engine
    (unsmoothed physical forcing + distinct physical response proxy; no synthetic hinge/smoothing;
    no global GHG backfill leakage into regional bifurcation likelihoods)
  - IPCC AR6 / FaIR v2.1 coupled multi-gas chemistry & 3-layer EBM impact attribution
    (initialized from multi-year forced GMST baseline with element-specific release timescales)
  - 3D spherical Lagrangian puff atmospheric dispersion simulation (< 1e-12 mass conservation)
  - Honest, Bayes-Factor-gated Alert Engine distinguishing empirical CSD from forcing proximity
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

from ..data.catalog import CATALOG_BY_ID, TIPPING_ELEMENTS
from ..data.ingest import CACHE_DIR, ingest_all_live_data
from .atmosphere import (
    CoupledAtmosphereClimateModel,
    compute_spatial_warming_pattern,
    make_baseline_state,
)
from .dispersion import GAS_SPECS, SphericalDispersionSimulator
from .hsmc import GAIAHSMCEngine, HSMCConfig

GLOBAL_STATE_PATH = CACHE_DIR / "global_state.json"


def _build_element_observations(
    el: Dict[str, Any],
    reg_df: pd.DataFrame,
    noaa: Dict[str, pd.DataFrame],
    glb_temp: pd.DataFrame,
) -> Dict[str, Any]:
    """
    Construct UNSMOOTHED, non-circular quarterly observation channels for an element:
      - y_forcing: normalized regional + global physical stress ratio (unsmoothed innovations!)
      - y_state:   distinct physical response proxy (`y_state_phys`: root-zone soil wetness deficit,
                   thaw-season skin temperature response, fire-season duff drying — ZERO synthetic
                   hinge or rolling moving-average pre-filtering!)
      - y_ghg_diag: global NOAA GHG YoY growth diagnostic (strictly non-backfilled, NaN before
                   series start; tracked as global context diagnostic, NOT fed into regional
                   bifurcation LLR to prevent global ENSO/fossil attribution errors!)
    """
    df = reg_df.copy().sort_values(["year", "quarter"]).reset_index(drop=True)
    df = df.merge(glb_temp[["q_label", "dT_pi_C"]], on="q_label", how="left")
    df["dT_pi_C"] = df["dT_pi_C"].ffill()

    # Global GHG diagnostic (NO bfill — keep NaN before valid NOAA series start!)
    pgas = el["primary_gas"]
    ghg_key = {"CO2": "co2_gl", "CH4": "ch4_gl", "N2O": "n2o_gl"}[pgas]
    gdf = noaa[ghg_key][["q_label", "value"]].rename(columns={"value": "ghg_val"})
    df = df.merge(gdf, on="q_label", how="left")
    ghg_yoy = df["ghg_val"].diff(4).values.astype(np.float64)
    valid_ghg = np.isfinite(ghg_yoy)
    if np.sum(valid_ghg) >= 16:
        base_vals = ghg_yoy[valid_ghg][:40]
        g_mean = float(np.mean(base_vals))
        g_std = max(float(np.std(base_vals)), 1e-3)
        y_ghg_diag = np.where(valid_ghg, np.clip((ghg_yoy - g_mean) / (2.5 * g_std), -2.5, 2.5), np.nan)
    else:
        y_ghg_diag = np.full(len(df), np.nan, dtype=np.float64)

    # Unsmoothed regional + global forcing ratio (NO ewm(span=6)!)
    mu_local = df["normalized_forcing_mu"].values.astype(np.float64)
    mu_global = df["dT_pi_C"].values.astype(np.float64) / max(el["threshold_global_C"]["central"], 0.5)
    y_forcing = (0.60 * mu_local + 0.40 * mu_global).astype(np.float64)

    # Unsmoothed distinct physical response proxy (NO rolling(4) or max(0, mu - 0.55) hinge!)
    y_state = df["y_state_phys"].values.astype(np.float64)

    return {
        "quarters": df["q_label"].tolist(),
        "years": df["year"].astype(int).tolist(),
        "quarter_nums": df["quarter"].astype(int).tolist(),
        "t_anom_C": np.round(df["t_anom_C"].values, 2).tolist(),
        "physical_stress_C": np.round(df["physical_stress_C"].values, 2).tolist(),
        "dT_pi_C": np.round(df["dT_pi_C"].values, 2).tolist(),
        "ghg_val": [None if pd.isna(v) else round(float(v), 2) for v in df["ghg_val"].values],
        "y_forcing": y_forcing,
        "y_state": y_state,
        "y_ghg_diag": y_ghg_diag,
    }


def _build_release_profile(el: Dict[str, Any], dt_yr: float = 0.25, years: int = 50) -> Dict[str, np.ndarray]:
    """
    Construct a physically grounded post-onset multi-gas emission trajectory using
    element-specific literature rise & decay timescales (`tau_rise_yr`, `tau_decay_yr`)
    calibrated to IPCC AR6 WG1 Ch. 5 and each element's vulnerable carbon pool.
    """
    n_steps = int(round(years / dt_yr))
    t = np.arange(n_steps, dtype=np.float64) * dt_yr
    pk = el["peak_release"]

    tau_rise = max(float(el.get("tau_rise_yr", 12.0)), 1.0)
    tau_decay = max(float(el.get("tau_decay_yr", 80.0)), 10.0)
    shape = (1.0 - np.exp(-t / tau_rise)) * np.exp(-np.maximum(0.0, t - tau_rise) / tau_decay)
    shape = shape / max(float(np.max(shape)), 1e-6)

    return {
        "co2_GtCO2_yr": pk["Gt_CO2_yr"] * shape,
        "ch4_Mt_yr": pk["Mt_CH4_yr"] * shape,
        "n2o_Mt_yr": pk["Mt_N2O_yr"] * shape,
    }


def run_full_global_analysis(
    force_refresh: bool = False,
    n_particles: int = 800,
    compute_dispersion: bool = True,
) -> Dict[str, Any]:
    """
    Execute the complete real-data GAIA-Tipping v2.0 pipeline across all 11 global elements,
    including HSMC v2.0 quarterly onset/regime-shift hazard estimation, IPCC AR6 climate impact
    attribution, 3D spherical gas dispersion simulation, and Bayes-Factor-gated alerting.
    """
    bundle = ingest_all_live_data(force=force_refresh)
    manifest = bundle["manifest"]
    noaa = bundle["noaa"]
    glb_temp = bundle["glb_temp"]
    regional = bundle["regional"]

    # Initialize 3-layer EBM from trailing 5-year forced GMST (NOT noisy single-quarter spike!)
    base_year = float(glb_temp["year_frac"].iloc[-1])
    base_state = make_baseline_state(
        year=base_year,
        co2_ppm=manifest["latest_co2_gl_ppm"],
        ch4_ppb=manifest["latest_ch4_gl_ppb"],
        n2o_ppb=manifest["latest_n2o_gl_ppb"],
        dT_K=manifest["trailing_5yr_global_dT_pi_C"],
    )
    climate_model = CoupledAtmosphereClimateModel(dt_yr=0.25)

    # Spatial warming pattern (36x72 global grid)
    grid_lats = np.linspace(-87.5, 87.5, 36)
    grid_lons = np.linspace(-177.5, 177.5, 72)
    warming_pattern = compute_spatial_warming_pattern(grid_lats, grid_lons)

    results_elements: List[Dict[str, Any]] = []
    alerts: List[Dict[str, Any]] = []

    for idx, el in enumerate(TIPPING_ELEMENTS):
        el_id = el["id"]
        obs = _build_element_observations(el, regional[el_id], noaa, glb_temp)

        # Normalized mu_crit prior from literature threshold ratio [min/cent, 1.0, max/cent]
        tg = el["threshold_global_C"]
        mu_crit_prior = (
            max(0.60, tg["min"] / tg["central"]),
            1.00,
            min(2.00, tg["max"] / tg["central"]),
        )

        hsmc = GAIAHSMCEngine(
            HSMCConfig(
                n_particles=n_particles,
                n_particles_h0=max(260, n_particles // 2),
                seed=20260 + idx * 17,
            )
        )
        # Do NOT feed global NOAA GHG growth into regional bifurcation likelihoods (fixes B1/B6!)
        fc = hsmc.fit_and_forecast(
            y_state=obs["y_state"],
            y_forcing=obs["y_forcing"],
            y_ghg=None,
            mu_crit_prior=mu_crit_prior,
            rate_sensitivity_prior=el["rate_sensitivity_c"],
            quarterly_weights=el["quarterly_weights"],
            last_year=obs["years"][-1],
            last_quarter=obs["quarter_nums"][-1],
            tipping_regime_type=el["tipping_regime_type"],
            has_independent_state_proxy=el["has_independent_state_proxy"],
        )

        # Climate impact attribution (50-year coupled FaIR v2.1 + IPCC AR6 + 3-layer EBM)
        prof = _build_release_profile(el, dt_yr=0.25, years=50)
        impact = climate_model.simulate_tipping_impact(
            initial_state=base_state,
            tip_co2_GtCO2_yr=prof["co2_GtCO2_yr"],
            tip_ch4_Mt_yr=prof["ch4_Mt_yr"],
            tip_n2o_Mt_yr=prof["n2o_Mt_yr"],
            ch4_is_ancient_carbon=el["ch4_is_ancient_carbon"],
        )

        yr_idx = np.arange(3, len(impact["years"]), 4)
        climate_impact = {
            "horizons_yr": [int(i + 1) for i in range(len(yr_idx))],
            "delta_co2_ppm": np.round(impact["delta_co2_ppm"][yr_idx], 3).tolist(),
            "delta_ch4_ppb": np.round(impact["delta_ch4_ppb"][yr_idx], 2).tolist(),
            "delta_n2o_ppb": np.round(impact["delta_n2o_ppb"][yr_idx], 3).tolist(),
            "delta_erf_Wm2": np.round(impact["delta_erf_Wm2"][yr_idx], 4).tolist(),
            "delta_T_global_C": np.round(impact["delta_T_K"][yr_idx], 4).tolist(),
            "delta_T_arctic_C": np.round(impact["delta_T_arctic_K"][yr_idx], 4).tolist(),
            "summary": {
                "dT_5yr_C": round(float(impact["delta_T_K"][min(19, len(impact["delta_T_K"]) - 1)]), 4),
                "dT_10yr_C": round(float(impact["delta_T_K"][min(39, len(impact["delta_T_K"]) - 1)]), 4),
                "dT_25yr_C": round(float(impact["delta_T_K"][min(99, len(impact["delta_T_K"]) - 1)]), 4),
                "dT_50yr_C": round(float(impact["delta_T_K"][-1]), 4),
                "dT_arctic_25yr_C": round(float(impact["delta_T_arctic_K"][min(99, len(impact["delta_T_arctic_K"]) - 1)]), 4),
                "peak_dERF_Wm2": round(float(np.max(impact["delta_erf_Wm2"])), 4),
                "peak_dCO2_ppm": round(float(np.max(impact["delta_co2_ppm"])), 3),
                "peak_dCH4_ppb": round(float(np.max(impact["delta_ch4_ppb"])), 2),
                "peak_dN2O_ppb": round(float(np.max(impact["delta_n2o_ppb"])), 3),
                "ch4_lifetime_shift_pct": round(
                    100.0 * float(np.max(impact["tau_ch4_tip_yr"] - impact["tau_ch4_base_yr"]) / np.mean(impact["tau_ch4_base_yr"])),
                    2,
                ),
            },
        }

        # 3D Spherical Dispersion Simulation for peak quarterly release pulse of primary gas
        dispersion_data: Optional[Dict[str, Any]] = None
        if compute_dispersion:
            pgas = el["primary_gas"]
            pk = el["peak_release"]
            peak_q_frac = max(el["quarterly_weights"].values())
            if pgas == "CO2":
                mass_kg = max(0.01, pk["Gt_CO2_yr"]) * peak_q_frac * 1e12
            elif pgas == "CH4":
                mass_kg = max(0.1, abs(pk["Mt_CH4_yr"])) * peak_q_frac * 1e9
            else:
                mass_kg = max(0.01, pk["Mt_N2O_yr"]) * peak_q_frac * 1e9

            q_start_map = {"Q1": 0.05, "Q2": 0.30, "Q3": 0.55, "Q4": 0.80}
            start_frac = q_start_map.get(el["peak_quarters"][0], 0.55)
            disp_sim = SphericalDispersionSimulator(seed=5000 + idx * 31)
            dispersion_data = disp_sim.simulate_release(
                source_lat=el["center_lat"],
                source_lon=el["center_lon"],
                gas=pgas,
                release_mass_kg=mass_kg,
                start_yr_frac=start_frac,
                total_days=365,
                n_puffs=240,
                release_days=91.31,
                snapshot_days=(3, 7, 14, 30, 60, 120, 180, 365),
                grid_nlat=36,
                grid_nlon=72,
            )

        n_hist = min(48, len(obs["quarters"]))
        el_record = {
            **el,
            "forecast": fc,
            "climate_impact": climate_impact,
            "dispersion": dispersion_data,
            "recent_observations": {
                "quarters": obs["quarters"][-n_hist:],
                "t_anom_C": obs["t_anom_C"][-n_hist:],
                "physical_stress_C": obs["physical_stress_C"][-n_hist:],
                "y_forcing": np.round(obs["y_forcing"][-n_hist:], 4).tolist(),
                "y_state": np.round(obs["y_state"][-n_hist:], 4).tolist(),
                "lambda_eff": fc["history_traces"]["lambda_eff"][-n_hist:],
                "m_eff": fc["history_traces"]["m_eff"][-n_hist:],
                "n_total_quarters_assimilated": len(obs["quarters"]),
            },
        }
        results_elements.append(el_record)

        # Generate structured Alert ONLY with honest, evidence-conditioned language!
        if fc["alert_tier"] in ("CRITICAL", "WARNING", "ADVISORY"):
            if fc["csd_supported"] and fc["log_bf10"] >= 1.1:
                ev_text = (
                    f"Bayesian SMC finds positive evidence for critical slowing down vs. colored-noise null "
                    f"(lambda={fc['current_state']['restoring_rate_lambda']:.2f} yr^-1, "
                    f"2D-OU lambda={fc['current_state']['kalman_2d_ou_lambda']:.2f} yr^-1, "
                    f"tempered log BF10={fc['log_bf10']:+.2f})."
                )
            else:
                ev_text = (
                    f"Forcing-proximity advisory only (mu={fc['current_state']['forcing_mu']:.2f} of central threshold; "
                    f"tempered log BF10={fc['log_bf10']:+.2f} does NOT confirm independent critical slowing down over colored noise)."
                )

            alerts.append({
                "alert_id": f"GAIA-{el_id.upper()[:8]}-{fc['expected_tipping_quarter']}",
                "element_id": el_id,
                "element_name": el["name"],
                "region": el["region"],
                "regime_label": el["regime_label"],
                "tipping_regime_type": el["tipping_regime_type"],
                "tier": fc["alert_tier"],
                "evidence_basis": fc["evidence_basis"],
                "csd_supported": fc["csd_supported"],
                "primary_gas": el["primary_gas"],
                "expected_tipping_quarter": fc["expected_tipping_quarter"],
                "ci90": [fc["ci90_low"], fc["ci90_high"]],
                "prob_5yr": fc["prob_5yr"],
                "prob_10yr": fc["prob_10yr"],
                "prob_10yr_h1_conditional": fc["prob_10yr_h1_conditional"],
                "certainty_score": max(fc["alert_certainty_5yr"], fc["alert_certainty_10yr"]),
                "log_bf10": fc["log_bf10"],
                "peak_release_GtCO2e_yr": el["peak_release"]["Gt_CO2e_yr"],
                "dT_25yr_C": climate_impact["summary"]["dT_25yr_C"],
                "dT_arctic_25yr_C": climate_impact["summary"]["dT_arctic_25yr_C"],
                "headline": (
                    f"{fc['alert_tier']} ({el['regime_label']}): {el['short_name']} conditional onset window "
                    f"{fc['expected_tipping_quarter']} (H1 90% CI: {fc['ci90_low']} to {fc['ci90_high']})"
                ),
                "summary": (
                    f"{ev_text} BMA 10-yr probability: {fc['prob_10yr']*100:.1f}% "
                    f"(H1 forcing-conditional: {fc['prob_10yr_h1_conditional']*100:.1f}%). "
                    f"Sustained post-onset flux ({el['peak_release']['Gt_CO2e_yr']:.2f} Gt CO2e/yr peak) adds "
                    f"+{climate_impact['summary']['dT_25yr_C']:.3f} degC global (+{climate_impact['summary']['dT_arctic_25yr_C']:.3f} degC Arctic) over 25 years."
                ),
                "issued_utc": datetime.now(timezone.utc).isoformat(),
            })

    tier_rank = {"CRITICAL": 0, "WARNING": 1, "ADVISORY": 2, "WATCH": 3}
    alerts.sort(key=lambda a: (tier_rank.get(a["tier"], 9), -a["prob_10yr"], -a["prob_10yr_h1_conditional"]))

    co2_df = noaa["co2_gl"][noaa["co2_gl"]["year"] >= 1985]
    ch4_df = noaa["ch4_gl"][noaa["ch4_gl"]["year"] >= 1985]
    n2o_df = noaa["n2o_gl"][noaa["n2o_gl"]["year"] >= 1985]
    glb_sub = glb_temp[glb_temp["year"] >= 1985]

    global_state = {
        "engine_version": "GAIA-HSMC v2.0 (Adversarially Audited)",
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "manifest": manifest,
        "global_timeseries": {
            "co2": {"quarters": co2_df["q_label"].tolist(), "values": np.round(co2_df["value"].values, 2).tolist()},
            "ch4": {"quarters": ch4_df["q_label"].tolist(), "values": np.round(ch4_df["value"].values, 2).tolist()},
            "n2o": {"quarters": n2o_df["q_label"].tolist(), "values": np.round(n2o_df["value"].values, 2).tolist()},
            "dT_pi": {"quarters": glb_sub["q_label"].tolist(), "values": np.round(glb_sub["dT_pi_C"].values, 3).tolist()},
        },
        "spatial_warming_pattern": {
            "lats": grid_lats.tolist(),
            "lons": grid_lons.tolist(),
            "pattern": np.round(warming_pattern, 3).tolist(),
        },
        "alerts": alerts,
        "elements": results_elements,
    }

    from ..data.ingest import _atomic_write_text

    _atomic_write_text(GLOBAL_STATE_PATH, json.dumps(global_state))
    return global_state


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="GAIA-HSMC v2.0 Global Tipping-Point Pipeline")
    parser.add_argument("--force-refresh", action="store_true", help="Force live re-download of NOAA/NASA telemetry")
    parser.add_argument("--n-particles", type=int, default=800, help="SMC particle count per element (200..50000)")
    parser.add_argument("--skip-dispersion", action="store_true", help="Skip 3D spherical dispersion pass")
    args = parser.parse_args()

    n_particles = max(200, min(50000, int(args.n_particles)))
    state = run_full_global_analysis(
        force_refresh=bool(args.force_refresh),
        n_particles=n_particles,
        compute_dispersion=not args.skip_dispersion,
    )
    print(f"Generated global state ({state['engine_version']}) with {len(state['elements'])} elements and {len(state['alerts'])} active alerts:")
    for el in state["elements"]:
        fc = el["forecast"]
        imp = el["climate_impact"]["summary"]
        print(
            f"  [{fc['alert_tier']:8s}] {el['short_name']:26s} | {el['regime_label']:28s} | "
            f"BMA10y={fc['prob_10yr']*100:5.1f}% (H1={fc['prob_10yr_h1_conditional']*100:5.1f}%) "
            f"| logBF={fc['log_bf10']:+5.2f} | 2DOU_lam={fc['current_state']['kalman_2d_ou_lambda']:.2f} | dT25={imp['dT_25yr_C']:+.3f}C"
        )
