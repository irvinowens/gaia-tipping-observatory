"""
GAIA Tipping Observatory — Automated Quarterly Model & Habitability Review Runner.

Scheduled for 09:00 PT on Jan 18, Apr 18, Jul 18, Oct 18 (after NASA GISTEMP v4
and NOAA GML publish each completed quarter's final observations).

Security & Fail-Closed Integrity Guarantees (Red Team Hardened):
  1. Snapshots prior production artifacts (global_state.json, habitability_index.json,
     benchmarks.json) in memory before refresh and RESTORES them automatically if ANY
     validation gate fails (zero silent overwrite of production caches on bad data!).
  2. Fails closed with exit code 2 if:
       - Any IPCC AR6 physics verification check fails
       - Blind-prior AUROC drops below 0.78
       - Hard red-noise false-positive rate exceeds 5.0%
       - Quarterly Biosphere Habitability Index swings by more than 15.0 percentage points
         without explicit human sign-off
  3. Includes a structured Hardware Cost vs. Scientific/Mathematical Improvement Assessment
     baseline slot (Spot A100 80GB vs. newer GCP accelerators) so the quarterly swarm
     delivers an explicit ROI & math-upgrade report for human rental decisions.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.benchmarks.validate import BENCHMARKS_PATH, run_comparative_benchmarks
from backend.data.ingest import CACHE_DIR, _atomic_write_text
from backend.engine.habitability import HABITABILITY_PATH, compute_habitability_index
from backend.engine.pipeline import GLOBAL_STATE_PATH, run_full_global_analysis

MAX_UNAPPROVED_HAB_DELTA_PP = 15.0
MIN_AUROC_GATE = 0.78
MAX_FPR_GATE_PCT = 5.0


def run_quarterly_review() -> tuple[dict, bool]:
    # Backup existing production artifacts so we can restore atomically if any gate fails
    backups: dict[Path, str] = {}
    for p in (GLOBAL_STATE_PATH, HABITABILITY_PATH, BENCHMARKS_PATH):
        if p.exists():
            backups[p] = p.read_text(encoding="utf-8")

    prior_state = json.loads(backups[GLOBAL_STATE_PATH]) if GLOBAL_STATE_PATH in backups else None
    prior_hab = json.loads(backups[HABITABILITY_PATH]) if HABITABILITY_PATH in backups else None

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
    hab_delta_pp = round(new_hab_pct - prior_hab_pct, 1) if prior_hab_pct is not None else 0.0

    gate_failures = []
    if not physics_pass:
        gate_failures.append("physics_verification_failed")
    if float(gaia_row["auroc"]) < MIN_AUROC_GATE:
        gate_failures.append(f"auroc_below_gate ({gaia_row['auroc']:.4f} < {MIN_AUROC_GATE})")
    if float(gaia_row["colored_noise_fpr_pct"]) > MAX_FPR_GATE_PCT:
        gate_failures.append(f"colored_noise_fpr_above_gate ({gaia_row['colored_noise_fpr_pct']:.1f}% > {MAX_FPR_GATE_PCT}%)")
    if prior_hab_pct is not None and abs(hab_delta_pp) > MAX_UNAPPROVED_HAB_DELTA_PP:
        gate_failures.append(f"habitability_jump_exceeds_guardrail ({hab_delta_pp:+.1f} pp > +/-{MAX_UNAPPROVED_HAB_DELTA_PP} pp)")

    gates_passed = len(gate_failures) == 0

    if not gates_passed:
        # Fail-closed: restore prior verified production artifacts so bad/poisoned runs never overwrite production
        for p, raw_txt in backups.items():
            _atomic_write_text(p, raw_txt)

    review = {
        "review_id": f"{now_utc.year}-Q{q_num}-{now_utc.strftime('%Y%m%d')}",
        "quarter": new_hab["quarter_label"],
        "completed_utc": now_utc.isoformat(),
        "status": "VERIFIED_LEADING" if gates_passed else "FAIL_CLOSED_HUMAN_REVIEW_REQUIRED",
        "gates_passed": gates_passed,
        "gate_failures": gate_failures,
        "auroc": gaia_row["auroc"],
        "colored_noise_fpr_pct": gaia_row["colored_noise_fpr_pct"],
        "r_tipping_recall_pct": gaia_row["r_tipping_recall_pct"],
        "out_of_model_ode_recall_pct": gaia_row.get("out_of_model_ode_recall_pct"),
        "quarter_mae": gaia_row["quarter_mae"],
        "physics_checks_passed": physics_pass,
        "habitability_pct": new_hab_pct,
        "prior_habitability_pct": prior_hab_pct,
        "habitability_delta_pp": hab_delta_pp,
        "habitability_envelope_pct": new_hab["structural_range_pct"],
        "manifest": new_state["manifest"],
        "forecast_drift": drift_rows,
        "hardware_baseline": {
            "current_accelerator": "NVIDIA A100 80GB (a2-highgpu-1g, GCP Spot Batch)",
            "current_schedule_gpu_hrs_month": 34.0,
            "requires_quarterly_cost_vs_improvement_assessment": True,
            "candidate_upgrades_to_evaluate": [
                "NVIDIA H100 80GB (a3-highgpu-1g Spot)",
                "NVIDIA H200 141GB (a3-ultragpu Spot)",
                "NVIDIA B200 / Blackwell (a4-highgpu Spot)",
                "Cloud TPU v5p / v6e (JAX/XLA vectorized SMC & spatial PDE)",
            ],
            "note": "Quarterly swarm must compare GCP Spot pricing vs. concrete mathematical/accuracy improvements (e.g., 2D spatial PDE tipping grids, coupled multi-element cascade SDEs, higher SMC particle counts, full HMC/NUTS hierarchical calibration) and present a recommendation for human approval before changing GPU hardware.",
        },
    }

    out_path = CACHE_DIR / f"quarterly_review_{review['review_id']}.json"
    _atomic_write_text(out_path, json.dumps(review, indent=2))
    print(json.dumps(review, indent=2))
    return review, gates_passed


if __name__ == "__main__":
    _, ok = run_quarterly_review()
    if not ok:
        sys.exit(2)
