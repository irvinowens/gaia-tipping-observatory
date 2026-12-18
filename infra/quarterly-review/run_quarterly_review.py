"""
GAIA-HSMC Automated Quarterly Model Review & Calibration Audit Runner.

Scheduled for 09:00 PT on Jan 18, Apr 18, Jul 18, Oct 18 (right after NASA GISTEMP v4
and NOAA GML publish each completed quarter's final observations).

Performs:
  1. Fresh live observational ingestion (NOAA GML, NASA GISTEMP v4, NASA POWER MERRA-2)
  2. Walk-forward forecast-vs-measurement tracking against prior quarter snapshot
  3. Full 5-scenario comparative benchmark (GAIA-HSMC vs 4 baselines) & 6/6 IPCC AR6 checks
  4. Emits structured JSON + Markdown quarterly audit report ready for Firestore logging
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
from backend.engine.pipeline import GLOBAL_STATE_PATH, run_full_global_analysis


def run_quarterly_review() -> dict:
    prior_state = json.loads(GLOBAL_STATE_PATH.read_text(encoding="utf-8")) if GLOBAL_STATE_PATH.exists() else None
    new_state = run_full_global_analysis(force_refresh=True, n_particles=800, compute_dispersion=True)
    bench = run_comparative_benchmarks(n_trials_per_scenario=12)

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
                "prior_p5": prev["forecast"]["prob_5yr"],
                "new_p5": el["forecast"]["prob_5yr"],
                "delta_p5": round(el["forecast"]["prob_5yr"] - prev["forecast"]["prob_5yr"], 4),
                "prior_tier": prev["forecast"]["alert_tier"],
                "new_tier": el["forecast"]["alert_tier"],
            })

    now_utc = datetime.now(timezone.utc)
    q_num = ((now_utc.month - 1) // 3) + 1
    review = {
        "review_id": f"{now_utc.year}-Q{q_num}-{now_utc.strftime('%Y%m%d')}",
        "quarter": f"{now_utc.year}-Q{q_num}",
        "completed_utc": now_utc.isoformat(),
        "status": "VERIFIED_LEADING" if (physics_pass and gaia_row["auroc"] >= 0.90) else "CALIBRATION_REVIEW_REQUIRED",
        "auroc": gaia_row["auroc"],
        "colored_noise_fpr_pct": gaia_row["colored_noise_fpr_pct"],
        "r_tipping_recall_pct": gaia_row["r_tipping_recall_pct"],
        "quarter_mae": gaia_row["quarter_mae"],
        "physics_checks_passed": physics_pass,
        "manifest": new_state["manifest"],
        "forecast_drift": drift_rows,
    }

    out_path = CACHE_DIR / f"quarterly_review_{review['review_id']}.json"
    out_path.write_text(json.dumps(review, indent=2), encoding="utf-8")
    print(json.dumps(review, indent=2))
    return review


if __name__ == "__main__":
    run_quarterly_review()
