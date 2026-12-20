# GAIA Tipping Observatory

**Live Observatory:** [https://gaiatippingobservatory.com](https://gaiatippingobservatory.com) (`www.` and `.org` also live)  
**Public MCP Endpoint for AI Agents:** `https://gaiatippingobservatory.com/mcp` ([Discovery JSON](https://gaiatippingobservatory.com/.well-known/mcp.json))

An open, continuously audited scientific workbench combining:

1. **GAIA-HSMC v2.0** (`backend/engine/`): A singularity-free hybrid stochastic–mechanistic Bayesian state-space engine for multi-GHG ($\text{CO}_2$, $\text{CH}_4$, $\text{N}_2\text{O}$) environmental tipping-point hazard forecasting, coupled IPCC AR6 / FaIR v2.1 radiative chemistry, 3-layer energy balance warming, and mass-conserving 3D spherical Lagrangian dispersion.
2. **GAIA-BSHP v1.1** (`backend/engine/habitability.py`): A 20,000-trial Common Random Numbers Monte Carlo model estimating the quarterly probability that coupled biological (human) and synthetic (AI) intelligence preserve a Holocene-like human-habitable biosphere through 2100.
3. **Interactive 3D Earth Web & Mobile App** (`frontend/` + `cloud-app/`): Real-time UTC solar terminator, elevation relief, procedural clouds, 3D gas dispersion plumes, Arctic-amplified warming, KaTeX scientific paper reader, and live MCP explorer.
4. **Two Open Scientific Pre-Prints** (`papers/`):
   - **Paper I:** [`papers/paper1_gaia_hsmc.md`](papers/paper1_gaia_hsmc.md) — Math, data provenance, and 189-trial blind-prior benchmarks behind GAIA-HSMC v2.0.
   - **Paper II:** [`papers/paper2_biosphere_habitability.md`](papers/paper2_biosphere_habitability.md) — Math, empirical anchors, and counterfactual ablations behind GAIA-BSHP v1.1.
5. **Lean 4.14.0 + Mathlib Formal Verification** (`formal_verification/`): **87 machine-checked theorems** (`Paper1_HSMC.lean` [26], `Paper1_AtmosphereDispersion.lean` [14], `Paper2_BSHP.lean` [11], `Sensor_Physics_And_Cost.lean` [23], `FluxChamber_Physics.lean` [13]) verifying the core real-valued mathematical derivations, conservation laws, stability conditions, probabilistic bounds, sensor & closed-chamber flux physics, electrical safety, Global South solar/battery sizing, privacy grid, and cloud cost scaling with zero `sorry`s and zero non-standard axioms.
6. **GAIA Open Flux Chamber v1 — Recommended Scientific Instrument** ([`hardware/gaia-flux-chamber-v1/`](hardware/gaia-flux-chamber-v1/)): An automated ~\$148–\$190 Bastviken closed soil & floating-wetland $\text{CO}_2$ / $\text{CH}_4$ flux chamber designed as a low-cost, high-spatial-replication complement to \$15k–\$25k commercial laser analyzers—featuring zero-silicone EPDM sealing, Xu et al. (2006) pressure equilibration, Pololu `#2808` high-side servo switching (`0 mA` hold), offline `DS3231` + MicroSD COSORE/BAWLD-CH4 CSV logging, WPL dry-air + 3-point HMR + local-lag ebullition partitioning, and SLSA Level 3 reproducible ESP32-S3 firmware.
7. **GAIA Open GHG Ground Node v1 — Educational / Local-Plume Reference** ([`hardware/gaia-node-v1/`](hardware/gaia-node-v1/)): An inexpensive (~\$89 electronics, 100% solderless Tier-1 core; ~\$55–\$65 global budget build) outdoor ambient $\text{CO}_2$ (+ optional Tier-2 $\text{CH}_4$ plume) node with parametric 3D-printable Stevenson shield, SLSA Level 3 reproducible firmware, and public-domain `openSenseMap.org` sync (`PDDL-1.0`). *(See its candid scientific scope notice explaining why closed flux chambers are required for ecosystem carbon budgets.)*
8. **Open Data & Licensing Ledger:** [`backend/data/DATA_LICENSES.md`](backend/data/DATA_LICENSES.md)

---

## Submitting Peer Critiques, Data Discrepancies & Bug Reports

We warmly welcome constructive scientific review, mathematical challenges, data discrepancy reports, and web/mobile bug reports via [GitHub Issues](https://github.com/irvinowens/gaia-tipping-observatory/issues):

- **Scientific Critique:** Challenge equations, priors, physical assumptions, or paper claims using the *Scientific Critique* issue template.
- **Data Discrepancy:** Report telemetry lags, licensing/attribution issues, or suggest open real-time GHG sensor feeds using the *Data Discrepancy* template.
- **Bug Report:** Report web, mobile, 3D globe, or MCP API bugs using the *Bug Report* template.

Please review our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) before participating. Valid technical reports and scientific critiques are triaged and proposed as **Draft Pull Requests** requiring CI verification and human maintainer approval before merging to `main`.

**Security Disclosures:** Please do **not** report security vulnerabilities in public issues. Follow [`SECURITY.md`](SECURITY.md) to submit a private GitHub Security Advisory.

---

## Quick Verification (Local)

```bash
PYTHONPATH=. pytest -v backend/tests/
node --test cloud-app/security.test.js
g++ -std=c++17 -Wall -Wextra -Werror -Werror=date-time -O2 -fsanitize=address,undefined \
  -Ihardware/gaia-node-v1/firmware/include hardware/gaia-node-v1/firmware/test/native/test_gaia_node.cpp \
  -o /tmp/test_gaia_node && /tmp/test_gaia_node
g++ -std=c++17 -Wall -Wextra -Werror -Werror=date-time -O2 -fsanitize=address,undefined \
  -Ihardware/gaia-flux-chamber-v1/firmware/include hardware/gaia-flux-chamber-v1/firmware/test/native/test_flux_chamber.cpp \
  -o /tmp/test_flux_chamber && /tmp/test_flux_chamber
bash .agents/skills/lean-math-verification/scripts/verify_lean.sh formal_verification
python -m backend.engine.pipeline
python -m backend.benchmarks.validate
python -m backend.engine.habitability
```

---

## License & Copyright

Code and ESP32 firmware are released under the [MIT License](LICENSE); open hardware schematics/CAD/BOM (`hardware/`) are dual-licensed `CERN-OHL-P-2.0 OR MIT`; scientific pre-prints (`papers/`), hardware docs, and quarterly dispatches are licensed under `CC-BY-4.0`. Observational datasets remain subject to their original open licenses documented in [`backend/data/DATA_LICENSES.md`](backend/data/DATA_LICENSES.md).

Copyright © 2027 Irvin Owens Jr. The views and opinions expressed on this site and repository are solely those of Irvin Owens Jr. and do not represent the views, policies, or positions of his employer.

*Made and maintained with [Google Antigravity](https://antigravity.google/).*
