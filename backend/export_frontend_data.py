"""Export real-data global_state.json and benchmarks.json into frontend/src/data/embeddedData.ts."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data_cache"
OUT = ROOT / "frontend" / "src" / "data" / "embeddedData.ts"


def export_embedded_data() -> None:
    state = json.loads((CACHE / "global_state.json").read_text(encoding="utf-8"))
    benchmarks = json.loads((CACHE / "benchmarks.json").read_text(encoding="utf-8"))

    # Keep all 11 elements, quarterly PMFs, climate impacts, and 3D dispersion puffs & col_grid
    # Strip redundant sfc_grid from embedded bundle to halve artifact size (col_grid + puffs drive 3D WebGL)
    compact_state = json.loads(json.dumps(state))
    for el in compact_state.get("elements", []):
        disp = el.get("dispersion")
        if disp and "snapshots" in disp:
            for snap in disp["snapshots"]:
                snap.pop("sfc_grid", None)
                # Round col_grid to 3 decimals for compact single-file bundle
                snap["col_grid"] = [[round(v, 3) for v in row] for row in snap.get("col_grid", [])]
        fc = el.get("forecast", {})
        fc.pop("history_traces", None)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    ts_content = (
        "import { BenchmarkData, GlobalState } from '../types';\n\n"
        f"export const EMBEDDED_GLOBAL_STATE: GlobalState = {json.dumps(compact_state, separators=(',', ':'))};\n\n"
        f"export const EMBEDDED_BENCHMARKS: BenchmarkData = {json.dumps(benchmarks, separators=(',', ':'))};\n"
    )
    OUT.write_text(ts_content, encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    export_embedded_data()
