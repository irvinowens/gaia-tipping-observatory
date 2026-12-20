# =============================================================================
# GAIA Open Flux Chamber v1 — Deterministic Compiler, Provenance & Archive Hook
# License: MIT
# Guarantees:
#   - Bit-for-bit reproducible builds (-f*-prefix-map, ARFLAGS=rcsD)
#   - Safe-by-default provenance tagging: local / dirty builds automatically
#     receive GAIA_FW_CHANNEL="custom", GAIA_FW_DIRTY=1, and default grouptag
#     "gaia-flux-v1-sandbox", AND redact GAIA_PUBLIC_GIT_SHA="custom" so public
#     GitHub fork commit SHAs cannot deanonymize home coordinates!
#   - GAIA_FW_CHANNEL="official" is emitted ONLY when explicitly requested AND
#     the source tree is clean (preserving 100% bit-for-bit --rebuild equality).
# =============================================================================
import os
import subprocess
from SCons.Script import Import

Import("env")

project_dir = os.path.abspath(env["PROJECT_DIR"])
pio_home = os.path.abspath(os.path.expanduser(os.environ.get("PLATFORMIO_CORE_DIR", "~/.platformio")))

fw_version = os.environ.get("GAIA_FW_VERSION") or "1.0.0-dev"
git_sha = os.environ.get("GAIA_GIT_SHA") or "local"
if not os.environ.get("SOURCE_DATE_EPOCH"):
    os.environ["SOURCE_DATE_EPOCH"] = "0"


def detect_dirty_tree(proj_dir: str) -> int:
    if os.environ.get("GAIA_FW_DIRTY") == "1":
        return 1
    try:
        res = subprocess.run(
            ["git", "rev-parse", "--is-inside-work-tree"],
            cwd=proj_dir,
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip() == "true":
            st = subprocess.run(
                ["git", "status", "--porcelain", "--", "."],
                cwd=proj_dir,
                capture_output=True,
                text=True,
                timeout=5,
            )
            return 1 if (st.returncode != 0 or bool(st.stdout.strip())) else 0
    except Exception:
        pass
    # Outside a git repo (e.g. hermetic Dockerfile.repro): honor explicit GAIA_FW_DIRTY
    return 0 if os.environ.get("GAIA_FW_DIRTY", "1") == "0" else 1


fw_dirty = detect_dirty_tree(project_dir)
req_channel = os.environ.get("GAIA_FW_CHANNEL", "custom")
fw_channel = "official" if (req_channel == "official" and fw_dirty == 0) else "custom"
# Privacy guard: never leak a tinkerer's public GitHub fork commit SHA in uploaded telemetry!
public_git_sha = git_sha if fw_channel == "official" else "custom"
default_grouptag = "gaia-flux-v1" if fw_channel == "official" else "gaia-flux-v1-sandbox"

repro_flags = [
    f"-ffile-prefix-map={project_dir}=/src",
    f"-fdebug-prefix-map={project_dir}=/src",
    f"-fmacro-prefix-map={project_dir}=/src",
    f"-ffile-prefix-map={pio_home}=/pio",
    f"-fdebug-prefix-map={pio_home}=/pio",
    f"-fmacro-prefix-map={pio_home}=/pio",
]

env.Append(CCFLAGS=repro_flags)
env.Append(
    CPPDEFINES=[
        ("GAIA_FW_VERSION", f'\\"{fw_version}\\"'),
        ("GAIA_GIT_SHA", f'\\"{git_sha}\\"'),
        ("GAIA_PUBLIC_GIT_SHA", f'\\"{public_git_sha}\\"'),
        ("GAIA_FW_CHANNEL", f'\\"{fw_channel}\\"'),
        ("GAIA_FW_DIRTY", fw_dirty),
        ("GAIA_DEFAULT_GROUPTAG", f'\\"{default_grouptag}\\"'),
    ]
)
env.Replace(ARFLAGS=["rcsD"])
