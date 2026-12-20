# =============================================================================
# GAIA Open GHG Ground Node v1 — Deterministic Merged factory.bin Builder
# License: MIT
# Produces a single 0x0-offset merged factory image for 1-click esp-web-tools
# Web Serial flashing, plus deterministic SHA-256 digest file.
# =============================================================================
import hashlib
import os
import subprocess
from SCons.Script import Import

Import("env")


def build_merged_factory(source, target, env):
    build_dir = env.subst("$BUILD_DIR")
    pioenv = env.subst("$PIOENV")
    mcu = env.BoardConfig().get("build.mcu", "esp32s3")

    bootloader = os.path.join(build_dir, "bootloader.bin")
    partitions = os.path.join(build_dir, "partitions.bin")
    firmware = os.path.join(build_dir, "firmware.bin")

    dist_dir = os.path.join(env.subst("$PROJECT_DIR"), "dist")
    os.makedirs(dist_dir, exist_ok=True)
    merged_bin = os.path.join(dist_dir, f"gaia-node-{pioenv}-factory.bin")

    # Resolve PlatformIO's bundled tool-esptoolpy directly (never depends on site-packages esptool)
    esptool_dir = env.PioPlatform().get_package_dir("tool-esptoolpy")
    esptool_py = os.path.join(esptool_dir, "esptool.py") if esptool_dir else env.subst("$UPLOADER")

    cmd = [
        env.subst("$PYTHONEXE"),
        esptool_py,
        "--chip",
        mcu,
        "merge_bin",
        "-o",
        merged_bin,
        "--flash_mode",
        "dio",
        "--flash_freq",
        "80m",
        "--flash_size",
        "4MB",
        "0x0",
        bootloader,
        "0x8000",
        partitions,
        "0x10000",
        firmware,
    ]
    subprocess.check_call(cmd)

    digest = hashlib.sha256(open(merged_bin, "rb").read()).hexdigest()
    sha_path = merged_bin + ".sha256"
    with open(sha_path, "w", encoding="utf-8") as fh:
        fh.write(f"{digest}  {os.path.basename(merged_bin)}\n")
    print(f"[GAIA] Merged reproducible factory binary: {merged_bin} (SHA-256: {digest})")


env.AddPostAction("$BUILD_DIR/${PROGNAME}.bin", build_merged_factory)
