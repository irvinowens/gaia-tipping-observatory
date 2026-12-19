# Repository Agent Rules — GAIA Tipping Observatory

## Mandatory Lean 4 Mathematical Verification Gate

Before declaring victory, issuing an `APPROVED` / `SATISFIED` review verdict, opening a Pull Request, or publishing any scientific paper, pre-print, whitepaper, technical specification, dispatch, or document containing mathematical formulas, derivations, inequalities, statistical intervals, conservation laws, or quantitative models:

1. **Invoke the `lean-math-verification` skill** (available globally via `lookup_skill("lean-math-verification")` and in `.agents/skills/lean-math-verification/SKILL.md`).
2. **Formalize and verify** all real-valued analytical mathematical claims in Lean 4 + Mathlib (`formal_verification/`), running:
   ```bash
   bash .agents/skills/lean-math-verification/scripts/verify_lean.sh formal_verification
   ```
3. **Zero shortcuts:** Every theorem MUST compile with zero errors, zero `sorry`, zero `admit`, zero `native_decide`, zero `unsafe`, and zero non-standard axioms (`NON_STANDARD_AXIOMS=0`; only `propext`, `Classical.choice`, `Quot.sound`).
4. **Fix discrepancies at the source:** If Lean exposes any error, loose bound, wrong sigma multiplier, or document-vs-code mismatch, iterate with domain reviewers to fix the document (and synced seed/embedded files or code comments) rather than weakening the Lean statement.
5. **Epistemic scope honesty:** Explicitly distinguish what Lean 4 machine-checked (exact real-valued mathematics) from what it did not check (floating-point runtime execution, empirical datasets, finite-sample Monte Carlo convergence, or physical truth of priors).
6. **Read-only reviewers & auditors:** Subagents without shell/write tools MUST NOT approve any mathematical document until they verify that a clean `verify_lean.sh` pass covers every newly added or modified mathematical claim.
