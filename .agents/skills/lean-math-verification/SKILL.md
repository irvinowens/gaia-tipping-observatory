---
name: lean-math-verification
description: >-
  Formally verify mathematical formulas, derivations, inequalities, statistical intervals,
  conservation laws, and model invariants in scientific papers, pre-prints, whitepapers,
  technical reports, and documentation using Lean 4 + Mathlib. ALL agents MUST invoke this
  skill and achieve a clean, zero-sorry, zero-custom-axiom Lean 4 verification before
  declaring victory, approving, or publishing any document containing mathematics.
---

# Lean 4 Mathematical Paper & Document Verification

Use this skill to machine-check the mathematics in any paper, pre-print, specification, technical report, or documentation before declaring victory.

## Mandatory Victory Gate

No agent may declare victory, issue an `APPROVED` / `SATISFIED` verdict, open a release PR, or publish a document containing mathematical formulas, derivations, bounds, numerical constants, or probabilistic claims until:

1. Every verifiable real-valued analytical claim in the document is formalized in Lean 4 + Mathlib.
2. `./scripts/verify_lean.sh <lean_project_dir>` exits `0` with **zero errors**, **zero warnings**, **zero `sorry`s**, **zero `admit`s**, **zero `native_decide`**, and **zero non-standard axioms** (only Lean's standard foundational axioms: `propext`, `Classical.choice`, `Quot.sound`).
3. Every discrepancy uncovered by Lean 4 has been resolved in the document (and any synced code, comments, embedded UI data, or build artifacts) and signed off by relevant domain reviewers.
4. Any verification claim written into the document includes an explicit **epistemic scope disclosure** (Section 6).

---

## Step-by-Step Procedure

### 1. Audit & Inventory Every Mathematical Claim

Read the target document(s) line by line and catalog every mathematical assertion:

- **Exact algebraic, stoichiometric, and numerical identities** (e.g., unit conversions, weighted sums, Gaussian $\pm k\sigma$ interval arithmetic, threshold conversions such as $e^{2.3}$ vs. $10$).
- **Calculus & analytical derivations** (e.g., derivatives, antiderivatives, $C^0$/$C^1$ continuity at piecewise joins, limits at removable singularities, asymptotic limits).
- **Dynamical systems & physics invariants** (e.g., equilibria, Routh–Hurwitz or Lyapunov stability, divergence-freedom, boundary tangency, mass/energy conservation, positive semi-definiteness of covariance matrices).
- **Probabilistic & measure-theoretic properties** (e.g., hazard/CDF bounds in $[0,1]$, timestep subdivision invariance, quadrature exactness, monotonicity of event probabilities, BMA/Bayesian odds identities).
- **Document-to-code alignment**: Cross-check every equation, constant, clipping bound, and floor in the document against its reference implementation (if code exists) so formulas and code agree 1-to-1.

### 2. Set Up or Reuse the Lean 4 + Mathlib Project

1. Ensure `elan`/`lean`/`lake` are on `PATH`:
   ```bash
   export PATH="$HOME/.elan/bin:$PATH"
   lean --version
   ```
   If Lean is not installed, install `elan` non-interactively and pin a Mathlib-cached toolchain (e.g., `leanprover/lean4:v4.14.0`).
2. If the repository already has a Lean verification directory (such as `formal_verification/`), reuse it. Otherwise initialize a clean Lake project with `lean-toolchain`, `lakefile.toml` (requiring `mathlib`), and a root `.lean` library file.
3. **Always fetch precompiled Mathlib binaries** before building:
   ```bash
   lake exe cache get
   ```
   Never compile Mathlib from source when cached `.olean` artifacts are available.
4. **Repository hygiene (mandatory):** Immediately add `<lean_project_dir>/.lake/` to `.gitignore` (and `<lean_project_dir>/` to `.gcloudignore` / `.dockerignore` if applicable) so multi-gigabyte `.lake/` build caches are never committed or uploaded.

### 3. Formalize Without Shortcuts

Organize theorems cleanly by paper/section (e.g., `Paper1_*.lean`, `Paper2_*.lean`).

**Strict Proof Integrity Rules:**
- **ZERO** `sorry`, `admit`, `axiom`, `native_decide`, `unsafe`, or `implemented_by`.
- **No vacuous theorems:** Verify that every hypothesis set is satisfiable in the intended physical/mathematical regime (never prove `False → P`).
- **No silent weakening:** If Lean fails to prove a claim as written in the paper, **stop and inspect the math**. Do not silently alter the Lean statement to make it pass while leaving the paper wrong.
- **Exactness over approximation:** Prefer exact symbolic/rational proofs (`norm_num`, `ring`, `field_simp`, `linarith`, `nlinarith`, `positivity`, `HasDerivAt`, `intervalIntegral`, `MeasureTheory`) over numerical heuristics. For improper special-function integrals (e.g., $\Gamma(1/3)$), clearly state what is proved directly (ODE, symmetry, scaling prefactor) versus any classical integral evaluation cited.

### 4. Run the Deterministic Verification & Axiom Audit

Run the bundled verification script on the Lean project directory:

```bash
bash <path/to/lean-math-verification>/scripts/verify_lean.sh <lean_project_dir>
```

The script enforces all four checks and fails closed on any violation:
1. `lake build` exits `0` with zero build failures.
2. Scans all `.lean` files for forbidden escape hatches (`sorry`, `admit`, `axiom`, `native_decide`, `unsafe`, `implemented_by`, `dbg_trace` in proofs).
3. Discovers every `theorem` declaration across the project (resolving full namespaces) and runs Lean's kernel `#print axioms` on every theorem.
4. Asserts `NON_STANDARD_AXIOMS=0` (only `propext`, `Classical.choice`, `Quot.sound` are permitted).

### 5. Iterate on Discrepancies Until 100% Clean

When Lean uncovers an error, imprecise inequality, missing assumption, or paper-vs-code mismatch:

1. Record the exact counterexample or proof witness (e.g., proving `Real.exp 2.3 < 10` or proving `1.65 - 0.954 * 0.65 ≠ 1.0`).
2. Iterate with the relevant domain/scientific/ethics agents to agree on the mathematically and physically faithful correction (fixing the prose, equations, code comments, or implementation as appropriate).
3. Update the document, any mirrored seed/embedded files, and the Lean proof suite.
4. Re-run `scripts/verify_lean.sh` plus all repository test/build suites until every check passes cleanly.

### 6. Mandatory Epistemic Scope Disclosure

Whenever documenting Lean 4 verification in a paper, README, PR, or final user response, explicitly distinguish:

- **What IS machine-checked:** Exact real-valued mathematical identities, derivatives, conservation laws, stability conditions, inequalities, and measure-theoretic bounds listed by file and theorem count (with zero `sorry`s and zero non-standard axioms).
- **What is NOT machine-checked:** Floating-point runtime equivalence of Python/NumPy/JavaScript/C++ implementations, empirical validity of observational datasets, finite-sample Monte Carlo/SMC convergence, or real-world physical truth of modeling priors.

Never claim that Lean 4 proves the empirical truth of a model or certifies unverified imperative code.
