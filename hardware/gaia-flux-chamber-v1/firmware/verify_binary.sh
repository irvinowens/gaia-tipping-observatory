#!/usr/bin/env bash
# =============================================================================
# GAIA Open Flux Chamber v1 — Zero-Trust Binary Verification Script
# License: MIT
# Independently proves that any hosted `gaia-flux-chamber-*-factory.bin`
# matches public source via SHA-256, GitHub SLSA Level 3 provenance, and
# optional `--rebuild` bit-for-bit byte equality inside Dockerfile.repro.
# =============================================================================
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <path/to/gaia-flux-chamber-<board>-factory.bin> [--sums SHA256SUMS.txt] [--offline-ok] [--rebuild --env <pioenv> --version <ver> --sha <sha> --epoch <unix_ts>]"
  exit 2
fi

BIN_FILE="$1"
shift

SUMS_FILE=""
OFFLINE_OK=0
DO_REBUILD=0
PIO_ENV="adafruit_qtpy_esp32s3_nopsram"
FW_VER="1.0.0"
GIT_SHA="dev"
EPOCH="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --sums) SUMS_FILE="$2"; shift 2 ;;
    --offline-ok) OFFLINE_OK=1; shift ;;
    --rebuild) DO_REBUILD=1; shift ;;
    --env) PIO_ENV="$2"; shift 2 ;;
    --version) FW_VER="$2"; shift 2 ;;
    --sha) GIT_SHA="$2"; shift 2 ;;
    --epoch) EPOCH="$2"; shift 2 ;;
    *) echo "Unknown flag: $1"; exit 2 ;;
  esac
done

case "$PIO_ENV" in
  adafruit_qtpy_esp32s3_nopsram|adafruit_feather_esp32s3_nopsram|esp32-s3-devkitc-1) ;;
  *) echo "FAIL: Unsupported --env '$PIO_ENV'"; exit 2 ;;
esac
[[ "$FW_VER" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "FAIL: Invalid --version '$FW_VER'"; exit 2; }
[[ "$GIT_SHA" =~ ^([0-9a-fA-F]{4,40}|dev|local)$ ]] || { echo "FAIL: Invalid --sha '$GIT_SHA'"; exit 2; }
[[ "$EPOCH" =~ ^[0-9]+$ ]] || { echo "FAIL: Invalid --epoch '$EPOCH'"; exit 2; }

[[ -f "$BIN_FILE" ]] || { echo "ERROR: Binary not found: $BIN_FILE"; exit 1; }

BIN_BASE="$(basename "$BIN_FILE")"
BIN_HASH="$(sha256sum "$BIN_FILE" | awk '{print $1}')"
VERIFIED_LAYERS=0
echo "==> [1/3] Local SHA-256: $BIN_HASH  ($BIN_BASE)"

if [[ -n "$SUMS_FILE" ]]; then
  [[ -f "$SUMS_FILE" ]] || { echo "ERROR: Checksum file not found: $SUMS_FILE"; exit 1; }
  EXPECTED="$(awk -v f="$BIN_BASE" '$2 == f {print $1; exit}' "$SUMS_FILE")"
  [[ -n "$EXPECTED" ]] || { echo "FAIL: Exact entry '$BIN_BASE' not found in $SUMS_FILE"; exit 1; }
  [[ "$EXPECTED" == "$BIN_HASH" ]] || { echo "FAIL: SHA-256 mismatch! expected=$EXPECTED actual=$BIN_HASH"; exit 1; }
  echo "    PASS: Exact SHA-256 matches $SUMS_FILE"
  VERIFIED_LAYERS=$((VERIFIED_LAYERS + 1))
fi

echo "==> [2/3] Verifying GitHub SLSA Level 3 / Sigstore Rekor provenance..."
if command -v gh >/dev/null 2>&1; then
  gh attestation verify "$BIN_FILE" \
    --repo "irvinowens/gaia-tipping-observatory" \
    --signer-workflow "irvinowens/gaia-tipping-observatory/.github/workflows/firmware-release.yml"
  echo "    PASS: Cryptographic Sigstore/SLSA provenance verified!"
  VERIFIED_LAYERS=$((VERIFIED_LAYERS + 1))
elif [[ "$OFFLINE_OK" -eq 1 && ( "$DO_REBUILD" -eq 1 || -n "$SUMS_FILE" ) ]]; then
  echo "    WARN: 'gh' CLI absent (--offline-ok explicitly allowed alongside local verification)."
else
  echo "FAIL: 'gh' CLI is required to verify SLSA provenance (or pass --offline-ok with --rebuild/--sums)."
  exit 1
fi

if [[ "$DO_REBUILD" -eq 1 ]]; then
  echo "==> [3/3] Rebuilding from public source inside Dockerfile.repro..."
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  OUT_DIR="$(mktemp -d)"
  trap 'rm -rf "$OUT_DIR"' EXIT
  docker build \
    -f "$SCRIPT_DIR/Dockerfile.repro" \
    --build-arg "GAIA_FW_VERSION=$FW_VER" \
    --build-arg "GAIA_GIT_SHA=$GIT_SHA" \
    --build-arg "SOURCE_DATE_EPOCH=$EPOCH" \
    --build-arg "GAIA_FW_CHANNEL=official" \
    --build-arg "GAIA_FW_DIRTY=0" \
    -t gaia-flux-chamber-repro-verify "$SCRIPT_DIR"
  docker run --rm \
    -e "GAIA_FW_VERSION=$FW_VER" \
    -e "GAIA_GIT_SHA=$GIT_SHA" \
    -e "SOURCE_DATE_EPOCH=$EPOCH" \
    -e "GAIA_FW_CHANNEL=official" \
    -e "GAIA_FW_DIRTY=0" \
    -v "$OUT_DIR:/out" \
    --entrypoint /bin/bash \
    gaia-flux-chamber-repro-verify \
    -c 'pio run -e "$1" && cp "dist/gaia-flux-chamber-$1-factory.bin" /out/' -- "$PIO_ENV"
  REBUILT="$OUT_DIR/gaia-flux-chamber-${PIO_ENV}-factory.bin"
  cmp -s "$BIN_FILE" "$REBUILT" || {
    echo "FAIL: Rebuilt binary differs from hosted binary! DO NOT FLASH!"
    exit 1
  }
  echo "    PASS: 100% BIT-FOR-BIT IDENTICAL TO PUBLIC OPEN-SOURCE CODE!"
  VERIFIED_LAYERS=$((VERIFIED_LAYERS + 1))
else
  echo "==> [3/3] Pass --rebuild to independently compile via Docker and prove bit-for-bit equality."
fi

[[ "$VERIFIED_LAYERS" -ge 1 ]] || { echo "FAIL: Zero verification layers completed."; exit 1; }
echo "SUCCESS: Flux chamber binary verified ($VERIFIED_LAYERS layer(s) passed)."
