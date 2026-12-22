#!/usr/bin/env python3
"""
GAIA Tipping Observatory — iOS Red Team Security & Privacy Static Verification Gate.

Enforces the 14-point Red Team Security & Privacy Spec and HIG jargon constraints across
`ios/GaiaObservatoryApp/` and `ios/Packages/GaiaFluxCore/`:
  1. Strictly read-only CoreBluetooth / BLE (zero writeValue, zero setNotifyValue(true),
     zero CBPeripheralManager, zero BLE OTA).
  2. Zero CoreLocation / GPS / AdSupport / AppTrackingTransparency / peripheral UUID persistence.
  3. Strict `#if DEBUG` confinement for any localhost / 127.0.0.1 / socket / virtual bridge code
     in `ios/GaiaObservatoryApp/`.
  4. Hardened `Info.plist`: NSBluetoothAlwaysUsageDescription present, zero NSLocation*,
     zero NSUserTrackingUsageDescription, zero NSAllowsArbitraryLoads=true.
  5. Hardened `PrivacyInfo.xcprivacy`: NSPrivacyTracking=false, empty tracking domains,
     empty collected data types, valid required-reason API declarations.
  6. Device-only Keychain token storage (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`),
     never `UserDefaults` or plaintext logs for `access_token`.
  7. Ephemeral `URLSession` uploader (`urlCache = nil`), strict `https://api.opensensemap.org`
     allowlist, unconditional redirect blocking (`willPerformHTTPRedirection -> nil`), zero `http://`.
  8. Hardened `WKWebView`: non-persistent data store, `javaScriptCanOpenWindowsAutomatically = false`,
     `allowsLinkPreview = false`, zero `WKScriptMessageHandler` / JS bridges, strict host allowlist.
  9. Zero third-party SDK dependencies in `project.yml` or `Package.swift`.
 10. Zero banned Bluetooth jargon (`GATT 133`, `PDU`, `EXT80`, `MTU`, `CCCD`) in SwiftUI UI strings.
"""

from __future__ import annotations

import argparse
import plistlib
import re
import sys
from pathlib import Path
from typing import List, Tuple


def strip_swift_comments(source: str) -> str:
    """Remove // line comments and /* ... */ block comments while preserving string literals and line count."""
    out: List[str] = []
    i = 0
    n = len(source)
    in_string = False
    escape = False
    while i < n:
        ch = source[i]
        if in_string:
            out.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue

        if ch == '"':
            in_string = True
            out.append(ch)
            i += 1
        elif ch == "/" and i + 1 < n and source[i + 1] == "/":
            while i < n and source[i] != "\n":
                i += 1
        elif ch == "/" and i + 1 < n and source[i + 1] == "*":
            depth = 1
            i += 2
            while i < n and depth > 0:
                if source[i] == "/" and i + 1 < n and source[i + 1] == "*":
                    depth += 1
                    i += 2
                elif source[i] == "*" and i + 1 < n and source[i + 1] == "/":
                    depth -= 1
                    i += 2
                else:
                    if source[i] == "\n":
                        out.append("\n")
                    i += 1
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def extract_string_literals(code_no_comments: str) -> List[Tuple[int, str]]:
    """Extract (1-based line number, string content) pairs from comment-stripped Swift code."""
    results: List[Tuple[int, str]] = []
    for line_no, line in enumerate(code_no_comments.splitlines(), start=1):
        for match in re.finditer(r'"((?:\\.|[^"\\])*)"', line):
            results.append((line_no, match.group(1)))
    return results


def lines_outside_if_debug(code_no_comments: str) -> List[Tuple[int, str]]:
    """Return (line_no, line) for lines that are compiled in Release builds (outside active #if DEBUG)."""
    # Stack entries: (is_debug_condition: bool, in_else_branch: bool)
    stack: List[Tuple[bool, bool]] = []
    release_lines: List[Tuple[int, str]] = []

    for line_no, raw_line in enumerate(code_no_comments.splitlines(), start=1):
        stripped = raw_line.strip()
        if stripped.startswith("#if "):
            cond = stripped[4:].strip()
            # Treat exact `#if DEBUG` (and `#if DEBUG && ...`) as debug-only; `#if !DEBUG` is NOT debug-only.
            is_debug = bool(re.match(r"^DEBUG(?:\s*&&.*)?$", cond))
            stack.append((is_debug, False))
            continue
        if stripped.startswith("#elseif "):
            if stack:
                cond = stripped[8:].strip()
                is_debug = bool(re.match(r"^DEBUG(?:\s*&&.*)?$", cond))
                stack[-1] = (is_debug, False)
            continue
        if stripped == "#else":
            if stack:
                was_debug, _ = stack[-1]
                stack[-1] = (was_debug, True)
            continue
        if stripped == "#endif":
            if stack:
                stack.pop()
            continue

        in_debug_only = any(is_dbg and not in_else for is_dbg, in_else in stack)
        if not in_debug_only:
            release_lines.append((line_no, raw_line))

    return release_lines


def run_gates(ios_dir: Path) -> List[str]:
    failures: List[str] = []
    app_dir = ios_dir / "GaiaObservatoryApp"
    core_dir = ios_dir / "Packages" / "GaiaFluxCore" / "Sources" / "GaiaFluxCore"

    if not app_dir.is_dir():
        return [f"Missing iOS app directory: {app_dir}"]

    app_swift_files = sorted(app_dir.rglob("*.swift"))
    core_swift_files = sorted(core_dir.rglob("*.swift")) if core_dir.is_dir() else []

    if not app_swift_files:
        failures.append(f"No Swift source files found under {app_dir}")

    # Gate 1 & 2: Strictly read-only BLE, zero CoreLocation, zero AdSupport/ATT
    forbidden_everywhere = [
        (r"\bwriteValue\s*\(", "Forbidden BLE GATT writeValue() call (strictly read-only BLE required)"),
        (r"\bsetNotifyValue\s*\(\s*true\b", "Forbidden CCCD write via setNotifyValue(true)"),
        (r"\bCBPeripheralManager\b", "Forbidden CBPeripheralManager usage (read-only central only)"),
        (r"\bCBMutableCharacteristic\b", "Forbidden CBMutableCharacteristic usage"),
        (r"\bimport\s+CoreLocation\b", "Forbidden CoreLocation import (zero GPS guarantee)"),
        (r"\bCLLocationManager\b", "Forbidden CLLocationManager usage"),
        (r"\bimport\s+AdSupport\b", "Forbidden AdSupport import"),
        (r"\bASIdentifierManager\b", "Forbidden IDFA / ASIdentifierManager usage"),
        (r"\bimport\s+AppTrackingTransparency\b", "Forbidden AppTrackingTransparency import"),
        (r"\bATTrackingManager\b", "Forbidden ATTrackingManager usage"),
    ]

    for swift_file in app_swift_files + core_swift_files:
        raw = swift_file.read_text(encoding="utf-8")
        cleaned = strip_swift_comments(raw)
        rel = swift_file.relative_to(ios_dir)

        for pattern, message in forbidden_everywhere:
            if re.search(pattern, cleaned):
                failures.append(f"[Gate 1/2] {rel}: {message}")

    # Gate 3, 7b, 8b: App-layer Release confinement, zero plain http://, zero JS bridge
    debug_only_patterns = [
        (r"127\.0\.0\.1", "Loopback IP 127.0.0.1 found outside #if DEBUG"),
        (r"\blocalhost\b", "localhost reference found outside #if DEBUG"),
        (r"\bNWConnection\b", "NWConnection socket code found outside #if DEBUG"),
        (r"\bCFSocket\b", "CFSocket code found outside #if DEBUG"),
        (r"\bAF_INET\b", "POSIX AF_INET socket code found outside #if DEBUG"),
        (r"\bVirtualTcp\b", "VirtualTcp bridge reference found outside #if DEBUG"),
    ]

    forbidden_app_patterns = [
        (r"\bWKScriptMessageHandler\b", "Forbidden WKScriptMessageHandler JS bridge"),
        (r"\baddScriptMessageHandler\b", "Forbidden addScriptMessageHandler JS bridge"),
        (r"\bevaluateJavaScript\s*\(", "Forbidden evaluateJavaScript bridge call"),
        (r"http://", "Plaintext http:// URL forbidden (strict HTTPS-only ATS)"),
    ]

    for swift_file in app_swift_files:
        raw = swift_file.read_text(encoding="utf-8")
        cleaned = strip_swift_comments(raw)
        rel = swift_file.relative_to(ios_dir)

        for pattern, message in forbidden_app_patterns:
            if re.search(pattern, cleaned):
                failures.append(f"[Gate 7/8] {rel}: {message}")

        for line_no, line in lines_outside_if_debug(cleaned):
            for pattern, message in debug_only_patterns:
                if re.search(pattern, line):
                    failures.append(f"[Gate 3] {rel}:{line_no}: {message}")

        # Ensure peripheral.identifier is never persisted into UserDefaults or uploaded
        if re.search(r"UserDefaults.*identifier|peripheral\.identifier\.uuidString", cleaned):
            failures.append(f"[Gate 2] {rel}: Never persist or serialize CBPeripheral.identifier.uuidString")

    for swift_file in core_swift_files:
        raw = swift_file.read_text(encoding="utf-8")
        cleaned = strip_swift_comments(raw)
        rel = swift_file.relative_to(ios_dir)
        for line_no, line in lines_outside_if_debug(cleaned):
            for pattern, message in debug_only_patterns:
                if re.search(pattern, line):
                    failures.append(f"[Gate 3] {rel}:{line_no}: {message}")

    # Gate 4: Info.plist validation
    info_plist_path = app_dir / "Resources" / "Info.plist"
    if not info_plist_path.is_file():
        failures.append(f"[Gate 4] Missing Info.plist at {info_plist_path}")
    else:
        try:
            with info_plist_path.open("rb") as fh:
                plist = plistlib.load(fh)
            bt_desc = plist.get("NSBluetoothAlwaysUsageDescription")
            if not isinstance(bt_desc, str) or len(bt_desc.strip()) < 20:
                failures.append("[Gate 4] Info.plist missing clear NSBluetoothAlwaysUsageDescription")
            for key in plist.keys():
                if key.startswith("NSLocation"):
                    failures.append(f"[Gate 4] Info.plist contains forbidden location key: {key}")
                if key == "NSUserTrackingUsageDescription":
                    failures.append("[Gate 4] Info.plist contains forbidden NSUserTrackingUsageDescription")
            ats = plist.get("NSAppTransportSecurity")
            if isinstance(ats, dict):
                if ats.get("NSAllowsArbitraryLoads") is True:
                    failures.append("[Gate 4] Info.plist has NSAllowsArbitraryLoads = true (forbidden)")
                if ats.get("NSAllowsArbitraryLoadsInWebContent") is True:
                    failures.append("[Gate 4] Info.plist has NSAllowsArbitraryLoadsInWebContent = true (forbidden)")
        except Exception as exc:
            failures.append(f"[Gate 4] Info.plist failed plistlib parsing: {exc}")

    # Gate 5: PrivacyInfo.xcprivacy validation
    privacy_path = app_dir / "Resources" / "PrivacyInfo.xcprivacy"
    if not privacy_path.is_file():
        failures.append(f"[Gate 5] Missing PrivacyInfo.xcprivacy at {privacy_path}")
    else:
        try:
            with privacy_path.open("rb") as fh:
                manifest = plistlib.load(fh)
            if manifest.get("NSPrivacyTracking") is not False:
                failures.append("[Gate 5] PrivacyInfo.xcprivacy must set NSPrivacyTracking = false")
            if manifest.get("NSPrivacyTrackingDomains") != []:
                failures.append("[Gate 5] PrivacyInfo.xcprivacy must set NSPrivacyTrackingDomains = []")
            if manifest.get("NSPrivacyCollectedDataTypes") != []:
                failures.append("[Gate 5] PrivacyInfo.xcprivacy must set NSPrivacyCollectedDataTypes = []")
            api_types = manifest.get("NSPrivacyAccessedAPITypes")
            if not isinstance(api_types, list) or len(api_types) == 0:
                failures.append("[Gate 5] PrivacyInfo.xcprivacy missing NSPrivacyAccessedAPITypes")
        except Exception as exc:
            failures.append(f"[Gate 5] PrivacyInfo.xcprivacy failed plistlib parsing: {exc}")

    # Gate 6: KeychainTokenStore verification
    keychain_path = app_dir / "Security" / "KeychainTokenStore.swift"
    if not keychain_path.is_file():
        failures.append(f"[Gate 6] Missing KeychainTokenStore.swift at {keychain_path}")
    else:
        kc_code = strip_swift_comments(keychain_path.read_text(encoding="utf-8"))
        if "kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly" not in kc_code:
            failures.append("[Gate 6] KeychainTokenStore must use kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly")
        if "UserDefaults" in kc_code:
            failures.append("[Gate 6] KeychainTokenStore must NEVER touch UserDefaults")
        if re.search(r"\b(print|NSLog)\s*\(", kc_code):
            failures.append("[Gate 6] KeychainTokenStore must NEVER use print() or NSLog()")

    # Gate 7: GaiaApiClient verification
    api_path = app_dir / "Network" / "GaiaApiClient.swift"
    if not api_path.is_file():
        failures.append(f"[Gate 7] Missing GaiaApiClient.swift at {api_path}")
    else:
        api_code = strip_swift_comments(api_path.read_text(encoding="utf-8"))
        if "URLSessionConfiguration.ephemeral" not in api_code:
            failures.append("[Gate 7] GaiaApiClient must use URLSessionConfiguration.ephemeral")
        if "urlCache = nil" not in api_code:
            failures.append("[Gate 7] GaiaApiClient must set urlCache = nil")
        if "api.opensensemap.org" not in api_code:
            failures.append("[Gate 7] GaiaApiClient missing strict api.opensensemap.org allowlist")
        if "willPerformHTTPRedirection" not in api_code or "completionHandler(nil)" not in api_code:
            failures.append("[Gate 7] GaiaApiClient must block all redirects via willPerformHTTPRedirection -> nil")
        if re.search(r"\b(print|NSLog)\s*\(", api_code):
            failures.append("[Gate 7] GaiaApiClient must NEVER use print() or NSLog()")

    # Gate 8: ObservatoryWebView verification
    web_path = app_dir / "Views" / "ObservatoryWebView.swift"
    if not web_path.is_file():
        failures.append(f"[Gate 8] Missing ObservatoryWebView.swift at {web_path}")
    else:
        web_code = strip_swift_comments(web_path.read_text(encoding="utf-8"))
        for required_snippet in [
            "nonPersistent()",
            "javaScriptCanOpenWindowsAutomatically = false",
            "allowsLinkPreview = false",
            "gaiatippingobservatory.com",
            "www.gaiatippingobservatory.com",
            "gaiatippingobservatory.org",
            "decidePolicyFor",
        ]:
            if required_snippet not in web_code:
                failures.append(f"[Gate 8] ObservatoryWebView missing required hardening: {required_snippet}")

    # Gate 9: Zero third-party SDK dependencies
    project_yml = ios_dir / "project.yml"
    if project_yml.is_file():
        yml_text = project_yml.read_text(encoding="utf-8")
        if re.search(r"url:\s*https?://", yml_text):
            failures.append("[Gate 9] project.yml must not pull remote third-party packages")

    package_swift = ios_dir / "Packages" / "GaiaFluxCore" / "Package.swift"
    if package_swift.is_file():
        pkg_text = strip_swift_comments(package_swift.read_text(encoding="utf-8"))
        if re.search(r"\.package\s*\(\s*url:", pkg_text):
            failures.append("[Gate 9] GaiaFluxCore Package.swift must not pull remote third-party packages")

    # Gate 10: Zero Bluetooth jargon in SwiftUI Views string literals
    views_dir = app_dir / "Views"
    banned_ui_jargon = [
        (r"\bGATT\s*133\b", "GATT 133"),
        (r"\bGATT\b", "GATT"),
        (r"\bPDU\b", "PDU"),
        (r"\bEXT80\b", "EXT80"),
        (r"\bMTU\b", "MTU"),
        (r"\bCCCD\b", "CCCD"),
        (r"\bCBError\b", "CBError"),
        (r"\bCBATTError\b", "CBATTError"),
    ]
    if views_dir.is_dir():
        for view_file in sorted(views_dir.rglob("*.swift")):
            cleaned = strip_swift_comments(view_file.read_text(encoding="utf-8"))
            rel = view_file.relative_to(ios_dir)
            for line_no, literal in extract_string_literals(cleaned):
                for pat, label in banned_ui_jargon:
                    if re.search(pat, literal, flags=re.IGNORECASE):
                        failures.append(f"[Gate 10] {rel}:{line_no}: Banned BLE jargon '{label}' in UI copy: \"{literal}\"")

    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify GAIA iOS Red Team security & privacy gates.")
    parser.add_argument("--ios-dir", default="ios", help="Path to ios/ directory (default: ios)")
    args = parser.parse_args()

    ios_dir = Path(args.ios_dir).resolve()
    failures = run_gates(ios_dir)

    if failures:
        print(f"FAIL: {len(failures)} iOS security gate violation(s) detected:", file=sys.stderr)
        for item in failures:
            print(f"  - {item}", file=sys.stderr)
        return 1

    print(f"PASS: All GAIA iOS Red Team security, privacy, plist & UI hygiene gates verified in {ios_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
