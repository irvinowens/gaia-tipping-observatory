#!/usr/bin/env bash
# Deterministic Lean 4 + Mathlib verification and kernel axiom audit script.
# Usage: bash verify_lean.sh [lean_project_dir]
set -euo pipefail

export PATH="$HOME/.elan/bin:$PATH"

PROJECT_DIR="${1:-formal_verification}"

if [[ ! -d "$PROJECT_DIR" ]]; then
  echo "ERROR: Lean project directory not found: $PROJECT_DIR" >&2
  exit 1
fi

if ! command -v lake >/dev/null 2>&1; then
  echo "ERROR: 'lake' not found on PATH (checked \$HOME/.elan/bin)." >&2
  exit 1
fi

cd "$PROJECT_DIR"

echo "==> [1/3] Running lake build in $(pwd)..."
lake build

echo "==> [2/3] Scanning Lean sources for forbidden proof shortcuts..."
python3 - <<'PY'
import pathlib, re, sys

root = pathlib.Path(".")
lean_files = sorted(
    p for p in root.rglob("*.lean")
    if ".lake" not in p.parts
)
if not lean_files:
    print("ERROR: No .lean files found.", file=sys.stderr)
    sys.exit(1)

def strip_comments(src: str) -> str:
    # Remove nested /- ... -/ block comments and -- line comments
    out = []
    i, n, depth = 0, len(src), 0
    while i < n:
        if depth == 0 and src[i:i+2] == "--":
            j = src.find("\n", i)
            if j == -1:
                break
            out.append("\n")
            i = j + 1
        elif src[i:i+2] == "/-":
            depth += 1
            i += 2
        elif depth > 0 and src[i:i+2] == "-/":
            depth -= 1
            i += 2
        elif depth == 0:
            out.append(src[i])
            i += 1
        else:
            if src[i] == "\n":
                out.append("\n")
            i += 1
    return "".join(out)

forbidden = [
    ("sorry", re.compile(r"\bsorry\b")),
    ("admit", re.compile(r"\badmit\b")),
    ("axiom", re.compile(r"(?m)^\s*(?:private\s+|protected\s+)?axiom\b")),
    ("native_decide", re.compile(r"\bnative_decide\b")),
    ("unsafe", re.compile(r"(?m)^\s*unsafe\b")),
    ("implemented_by", re.compile(r"@\[[^\]]*\bimplemented_by\b")),
]

violations = []
for path in lean_files:
    cleaned = strip_comments(path.read_text(encoding="utf-8"))
    for label, pat in forbidden:
        for m in pat.finditer(cleaned):
            line_no = cleaned.count("\n", 0, m.start()) + 1
            violations.append(f"{path}:{line_no}: forbidden token '{label}'")

if violations:
    print("ERROR: Forbidden Lean shortcuts detected:", file=sys.stderr)
    for v in violations:
        print("  -", v, file=sys.stderr)
    sys.exit(1)

print(f"OK: Scanned {len(lean_files)} Lean files — zero sorry/admit/axiom/native_decide/unsafe.")
PY

echo "==> [3/3] Auditing kernel axioms (#print axioms) for every theorem..."
python3 - <<'PY'
import pathlib, re, subprocess, sys

root = pathlib.Path(".")
lean_files = sorted(
    p for p in root.rglob("*.lean")
    if ".lake" not in p.parts
)

def strip_comments(src: str) -> str:
    out = []
    i, n, depth = 0, len(src), 0
    while i < n:
        if depth == 0 and src[i:i+2] == "--":
            j = src.find("\n", i)
            if j == -1:
                break
            out.append("\n")
            i = j + 1
        elif src[i:i+2] == "/-":
            depth += 1
            i += 2
        elif depth > 0 and src[i:i+2] == "-/":
            depth -= 1
            i += 2
        elif depth == 0:
            out.append(src[i])
            i += 1
        else:
            if src[i] == "\n":
                out.append("\n")
            i += 1
    return "".join(out)

imports = []
theorems = []

for path in lean_files:
    mod_name = ".".join(path.with_suffix("").parts)
    cleaned = strip_comments(path.read_text(encoding="utf-8"))
    ns_stack = []
    file_thms = []
    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        m_ns = re.match(r"^namespace\s+([A-Za-z0-9_.]+)", line)
        if m_ns:
            ns_stack.append(m_ns.group(1))
            continue
        m_end = re.match(r"^end(?:\s+([A-Za-z0-9_.]+))?$", line)
        if m_end:
            target = m_end.group(1)
            if target and ns_stack and ns_stack[-1] == target:
                ns_stack.pop()
            elif not target and ns_stack:
                ns_stack.pop()
            continue
        m_thm = re.match(r"^(?:protected\s+)?theorem\s+([A-Za-z0-9_']+)", line)
        if m_thm:
            name = m_thm.group(1)
            fq = ".".join(ns_stack + [name]) if ns_stack else name
            file_thms.append(fq)
    if file_thms:
        imports.append(mod_name)
        theorems.extend(file_thms)

if not theorems:
    print("ERROR: Zero theorems found to audit.", file=sys.stderr)
    sys.exit(1)

script_lines = [f"import {m}" for m in imports] + [f"#print axioms {t}" for t in theorems]
res = subprocess.run(
    ["lake", "env", "lean", "--stdin"],
    input="\n".join(script_lines) + "\n",
    text=True,
    capture_output=True,
)
if res.returncode != 0:
    print("ERROR: Kernel axiom audit failed:", file=sys.stderr)
    print(res.stdout, file=sys.stderr)
    print(res.stderr, file=sys.stderr)
    sys.exit(1)

allowed = {"propext", "Classical.choice", "Quot.sound"}
bad = []
checked = 0
for ln in res.stdout.splitlines():
    if "depends on axioms:" in ln:
        checked += 1
        rhs = ln.split("depends on axioms:", 1)[1]
        used = set(re.findall(r"[A-Za-z0-9_.]+", rhs))
        extra = used - allowed
        if extra:
            bad.append((ln, sorted(extra)))
    elif "does not depend on any axioms" in ln:
        checked += 1

if checked != len(theorems):
    print(f"ERROR: Expected {len(theorems)} axiom reports, got {checked}.", file=sys.stderr)
    print(res.stdout, file=sys.stderr)
    sys.exit(1)

if bad:
    print("ERROR: Non-standard axioms detected:", file=sys.stderr)
    for ln, extra in bad:
        print(f"  - {ln} (extra: {extra})", file=sys.stderr)
    sys.exit(1)

print(f"PASS: Verified {checked} theorems across {len(imports)} module(s); NON_STANDARD_AXIOMS=0.")
PY
