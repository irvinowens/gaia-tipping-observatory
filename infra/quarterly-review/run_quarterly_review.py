"""
GAIA Tipping Observatory — Automated Quarterly Model & Habitability Review Runner.

Scheduled for 09:00 PT on Jan 18, Apr 18, Jul 18, Oct 18 (after NASA GISTEMP v4
and NOAA GML publish each completed quarter's final observations).

Performs:
  1. Fresh live observational ingestion (NOAA GML, NASA GISTEMP v4, NASA POWER MERRA-2)
  2. GAIA-HSMC v2.0 global 11-element tipping & dispersion update + walk-forward drift tracking
  3. Full 7-scenario blind-prior + out-of-model ODE benchmark & 6/6 IPCC AR6 physics verification
  4. GAIA-BSHP v1.1 Biosphere Habitability Probability Index recalculation (20,000 CRN trials)
  5. Emits structured JSON quarterly audit report ready for swarm editorial review, GitHub commit, and Firestore logging
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.benchmarks.validate import run_comparative_benchmarks
from backend.data.ingest import CACHE_DIR
from backend.engine.habitability import HABITABILITY_PATH, compute_habitability_index
from backend.engine.pipeline import GLOBAL_STATE_PATH, run_full_global_analysis


def run_quarterly_review() -> dict:
    prior_state = json.loads(GLOBAL_STATE_PATH.read_text(encoding="utf-8")) if GLOBAL_STATE_PATH.exists() else None
    prior_hab = json.loads(HABITABILITY_PATH.read_text(encoding="utf-8")) if HABITABILITY_PATH.exists() else None

    new_state = run_full_global_analysis(force_refresh=True, n_particles=800, compute_dispersion=True)
    bench = run_comparative_benchmarks(n_trials_per_scenario=30)
    new_hab = compute_habitability_index(global_state=new_state, n_samples=20000)

    gaia_row = next(r for r in bench["leaderboard"] if r["model"] == "GAIA_HSMC")
    physics_pass = all(c["passed"] for c in bench["physics_verification"])

    drift_rows = []
    if prior_state:
        prior_by_id = {e["id"]: e for e in prior_state.get("elements", [])}
        for el in new_state["elements"]:
            prev = prior_by_id.get(el["id"])
            if not prev:
                continue
            drift_rows.append({
                "element_id": el["id"],
                "prior_tip_q": prev["forecast"]["expected_tipping_quarter"],
                "new_tip_q": el["forecast"]["expected_tipping_quarter"],
                "prior_p10_bma": prev["forecast"]["prob_10yr"],
                "new_p10_bma": el["forecast"]["prob_10yr"],
                "delta_p10_bma": round(el["forecast"]["prob_10yr"] - prev["forecast"]["prob_10yr"], 4),
                "prior_tier": prev["forecast"]["alert_tier"],
                "new_tier": el["forecast"]["alert_tier"],
                "csd_supported": el["forecast"].get("csd_supported", False),
            })

    now_utc = datetime.now(timezone.utc)
    q_num = ((now_utc.month - 1) // 3) + 1
    prior_hab_pct = prior_hab.get("headline_probability_pct") if prior_hab else None
    new_hab_pct = new_hab["headline_probability_pct"]

    review = {
        "review_id": f"{now_utc.year}-Q{q_num}-{now_utc.strftime('%Y%m%d')}",
        "quarter": new_hab["quarter_label"],
        "completed_utc": now_utc.isoformat(),
        "status": (
            "VERIFIED_LEADING"
            if (physics_pass and gaia_row["auroc"] >= 0.78 and gaia_row["colored_noise_fpr_pct"] <= 5.0)
            else "CALIBRATION_REVIEW_REQUIRED"
        ),
        "auroc": gaia_row["auroc"],
        "colored_noise_fpr_pct": gaia_row["colored_noise_fpr_pct"],
        "r_tipping_recall_pct": gaia_row["r_tipping_recall_pct"],
        "out_of_model_ode_recall_pct": gaia_row.get("out_of_model_ode_recall_pct"),
        "quarter_mae": gaia_row["quarter_mae"],
        "physics_checks_passed": physics_pass,
        "habitability_pct": new_hab_pct,
        "prior_habitability_pct": prior_hab_pct,
        "habitability_delta_pp": round(new_hab_pct - prior_hab_pct, 1) if prior_hab_pct is not None else 0.0,
        "habitability_envelope_pct": new_hab["structural_range_pct"],
        "manifest": new_state["manifest"],
        "forecast_drift": drift_rows,
    }

    out_path = CACHE_DIR / f"quarterly_review_{review['review_id']}.json"
    out_path.write_text(json.dumps(review, indent=2), encoding="utf-8")
    print(json.dumps(review, indent=2))
    return review


if __name__ == "__main__":
    run_quarterly_review()
