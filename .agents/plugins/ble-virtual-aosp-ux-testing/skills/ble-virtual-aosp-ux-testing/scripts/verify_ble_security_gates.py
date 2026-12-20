#!/usr/bin/env python3
"""
Reusable Red Team Static Security Gate for Virtualized BLE + AOSP Android Projects.

Checks:
  1. AndroidManifest.xml enforces `usesCleartextTraffic="false"` and `neverForLocation` on BLUETOOTH_SCAN.
  2. Zero Google Play Services / Firebase dependencies (unless `--allow-play-services` is passed).
  3. Zero localhost TCP / virtual L2CAP socket code leaked into `src/main` or `src/release`.
  4. Strictly read-only / zero-pairing BLE guarantees in Android (`writeCharacteristic`, `createBond`)
     and embedded firmware (`ESP_GATT_PERM_WRITE`, `WRITE_NR`, `BLE_GATT_CHR_F_WRITE`), unless
     `--allow-ble-writes` is passed.
"""

from __future__ import annotations

import argparse
import pathlib
import sys


def strip_line_comments(line: str) -> str:
    return line.split("//", 1)[0]


def scan_files(root: pathlib.Path, exts: tuple[str, ...]) -> list[pathlib.Path]:
    if not root.exists():
        return []
    return sorted(p for p in root.rglob("*") if p.is_file() and p.suffix in exts)


def main() -> int:
    parser = argparse.ArgumentParser(description="Static BLE + AOSP Red Team security auditor.")
    parser.add_argument("--android-dir", type=pathlib.Path, required=True, help="Path to Android project root (containing app/)")
    parser.add_argument("--firmware-dir", type=pathlib.Path, default=None, help="Optional path to embedded firmware source root")
    parser.add_argument("--allow-play-services", action="store_true", help="Allow Google Play Services / Firebase dependencies")
    parser.add_argument("--allow-ble-writes", action="store_true", help="Allow BLE GATT writes / pairing")
    args = parser.parse_args()

    failures: list[str] = []
    checks_passed: list[str] = []

    app_dir = args.android_dir / "app" if (args.android_dir / "app").exists() else args.android_dir

    # 1. AndroidManifest checks
    manifest_path = app_dir / "src/main/AndroidManifest.xml"
    if not manifest_path.exists():
        failures.append(f"Missing AndroidManifest.xml at {manifest_path}")
    else:
        manifest = manifest_path.read_text(encoding="utf-8")
        if 'usesCleartextTraffic="false"' in manifest:
            checks_passed.append("AndroidManifest: usesCleartextTraffic=false")
        else:
            failures.append(f'{manifest_path}: missing android:usesCleartextTraffic="false"')

        if "BLUETOOTH_SCAN" in manifest:
            if "neverForLocation" in manifest:
                checks_passed.append("AndroidManifest: BLUETOOTH_SCAN uses neverForLocation (zero GPS tracking)")
            else:
                failures.append(f"{manifest_path}: BLUETOOTH_SCAN missing usesPermissionFlags=neverForLocation")

    # 2. AOSP / Zero Play Services check
    gradle_candidates = [app_dir / "build.gradle.kts", app_dir / "build.gradle"]
    gradle_file = next((p for p in gradle_candidates if p.exists()), None)
    if gradle_file is None:
        failures.append(f"Missing Gradle build file under {app_dir}")
    elif not args.allow_play_services:
        gradle_text = gradle_file.read_text(encoding="utf-8")
        if "play-services" in gradle_text or "com.google.firebase" in gradle_text:
            failures.append(f"{gradle_file}: Play Services / Firebase dependency found (AOSP compatibility violation)")
        else:
            checks_passed.append("Gradle: Zero Google Play Services / Firebase (AOSP & global/Asia ready)")

    # 3. Release / Main isolation from debug virtual L2CAP sockets
    for rel_sub in ("src/release", "src/main"):
        sub_dir = app_dir / rel_sub
        leaks: list[str] = []
        for path in scan_files(sub_dir, (".kt", ".java")):
            for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                code = strip_line_comments(line)
                if "127.0.0.1" in code or "VirtualL2cap" in code:
                    leaks.append(f"{path}:{lineno}: {line.strip()}")
                if rel_sub == "src/release" and "java.net.Socket" in code:
                    leaks.append(f"{path}:{lineno}: raw TCP Socket in release source set")
        if leaks:
            failures.extend(f"Debug-virtual-transport leak in {rel_sub}: {x}" for x in leaks)
        else:
            checks_passed.append(f"Android {rel_sub}: Zero localhost/VirtualL2cap socket leakage")

    # 4. Read-only BLE & zero-pairing checks (Android + Firmware)
    if not args.allow_ble_writes:
        android_write_hits: list[str] = []
        for path in scan_files(app_dir / "src/main", (".kt", ".java")):
            for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                code = strip_line_comments(line)
                for forbidden in ("writeCharacteristic(", "createBond(", "setPin(", "setPairingConfirmation("):
                    if forbidden in code:
                        android_write_hits.append(f"{path}:{lineno}: {forbidden}")
        if android_write_hits:
            failures.extend(f"Android read-only BLE violation: {x}" for x in android_write_hits)
        else:
            checks_passed.append("Android src/main: Strictly read-only BLE (0 writes, 0 pairing/bonding)")

        if args.firmware_dir is not None:
            fw_write_hits: list[str] = []
            for path in scan_files(args.firmware_dir, (".c", ".cc", ".cpp", ".h", ".hpp", ".rs")):
                for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                    code = strip_line_comments(line)
                    for forbidden in ("ESP_GATT_PERM_WRITE", "WRITE_NR", "BLE_GATT_CHR_F_WRITE", "BLE_GATT_CHR_F_WRITE_NO_RSP"):
                        if forbidden in code:
                            fw_write_hits.append(f"{path}:{lineno}: {forbidden}")
            if fw_write_hits:
                failures.extend(f"Firmware read-only BLE violation: {x}" for x in fw_write_hits)
            else:
                checks_passed.append("Firmware: Strictly read-only GATT attributes (0 writable perms)")

    for item in checks_passed:
        print(f"  [PASS] {item}")

    if failures:
        print("\nSECURITY GATE FAILED:", file=sys.stderr)
        for item in failures:
            print(f"  [FAIL] {item}", file=sys.stderr)
        return 1

    print("\nBLE_AOSP_SECURITY_GATES: ALL_PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
