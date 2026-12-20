# =============================================================================
# GAIA Open GHG Ground Node v1 — Deterministic Compiler, Macro & Archive Hook
# License: MIT
# Ensures bit-for-bit reproducible ESP32 ELF/.bin artifacts across build hosts.
# =============================================================================
import os
from SCons.Script import Import

Import("env")

project_dir = os.path.abspath(env["PROJECT_DIR"])
pio_home = os.path.abspath(os.path.expanduser(os.environ.get("PLATFORMIO_CORE_DIR", "~/.platformio")))

fw_version = os.environ.get("GAIA_FW_VERSION") or "1.0.0-dev"
git_sha = os.environ.get("GAIA_GIT_SHA") or "local"
if not os.environ.get("SOURCE_DATE_EPOCH"):
    os.environ["SOURCE_DATE_EPOCH"] = "0"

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
    ]
)
env.Replace(ARFLAGS=["rcsD"])  # Deterministic static archive timestamps/UID/GID
