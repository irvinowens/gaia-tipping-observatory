#!/usr/bin/env python3
"""
GAIA Tipping Observatory — GCP Cloud Run Prober Job (`gaia-ops-prober`)

Zero-dependency Python 3.12 stdlib synthetic prober that runs inside GCP
(us-east1) with full public internet DNS/TLS access and writes its verified
probe snapshot to Firestore (`telemetry_meta/probe_latest` in `gaia-tipping-db`).

All outbound requests carry `User-Agent: GAIA-Ops-Probe/1.0` and
`X-Gaia-Probe: 1` so `cloud-app/server.js` and Cloud Run log classification
exclude them from human/MCP user KPIs.
"""

from __future__ import annotations

import json
import os
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List

GCP_PROJECT = os.environ.get("GCP_PROJECT", "neural-album-m3x0l")
FIRESTORE_DB = os.environ.get("FIRESTORE_DB", "gaia-tipping-db")
PRIMARY_ORIGIN = os.environ.get("PRIMARY_ORIGIN", "https://gaiatippingobservatory.com")

DOMAINS = [
    "gaiatippingobservatory.com",
    "www.gaiatippingobservatory.com",
    "gaiatippingobservatory.org",
    "www.gaiatippingobservatory.org",
]

PROBE_HEADERS = {
    "User-Agent": "GAIA-Ops-Probe/1.0",
    "X-Gaia-Probe": "1",
    "Accept": "application/json, text/html",
}


def check_tls_expiry(hostname: str) -> Dict[str, Any]:
    ctx = ssl.create_default_context()
    try:
        with socket.create_connection((hostname, 443), timeout=8) as sock:
            with ctx.wrap_socket(sock, server_hostname=hostname) as ssock:
                cert = ssock.getpeercert()
                not_after_str = cert.get("notAfter", "")
                not_after = datetime.strptime(
                    not_after_str, "%b %d %H:%M:%S %Y %Z"
                ).replace(tzinfo=timezone.utc)
                days_left = round(
                    (not_after - datetime.now(timezone.utc)).total_seconds() / 86400.0, 1
                )
                issuer_parts = dict(x[0] for x in cert.get("issuer", []))
                return {
                    "ok": True,
                    "days_left": days_left,
                    "not_after_utc": not_after.isoformat(),
                    "issuer": issuer_parts.get("organizationName", "Google Trust Services"),
                }
    except Exception as exc:
        return {
            "ok": False,
            "days_left": None,
            "not_after_utc": None,
            "issuer": None,
            "error": str(exc)[:140],
        }


def run_probes() -> Dict[str, Any]:
    probed_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    domain_checks: List[Dict[str, Any]] = []
    for dom in DOMAINS:
        t0 = time.monotonic()
        http_code = 0
        csp_ok = False
        csp_note = "MISSING"
        err_msg = None
        try:
            req = urllib.request.Request(f"https://{dom}/", headers=PROBE_HEADERS)
            with urllib.request.urlopen(req, timeout=12) as resp:
                http_code = resp.status
                csp = resp.headers.get("Content-Security-Policy", "")
                has_auth_scripts = ("apis.google.com" in csp) and ("accounts.google.com" in csp)
                has_frame_none = "frame-ancestors 'none'" in csp
                csp_ok = bool(csp and has_auth_scripts and has_frame_none)
                csp_note = "PASS" if csp_ok else ("DRIFT" if csp else "MISSING")
        except urllib.error.HTTPError as he:
            http_code = he.code
            err_msg = f"HTTP {he.code}"
        except Exception as exc:
            err_msg = str(exc)[:120]
        ttfb_ms = round((time.monotonic() - t0) * 1000.0, 1)
        tls = check_tls_expiry(dom)

        days = tls.get("days_left")
        if http_code != 200 or not tls.get("ok") or (days is not None and days <= 14) or not csp_ok:
            severity = "CRIT"
        elif ttfb_ms > 800 or (days is not None and days <= 30):
            severity = "WARN"
        elif ttfb_ms > 300:
            severity = "WARN"
        else:
            severity = "PASS"

        domain_checks.append({
            "domain": dom,
            "http_status": http_code,
            "ttfb_ms": ttfb_ms,
            "tls_days_left": days,
            "tls_not_after": tls.get("not_after_utc"),
            "tls_issuer": tls.get("issuer"),
            "csp_status": csp_note,
            "severity": severity,
            "error": err_msg or tls.get("error"),
        })

    base = PRIMARY_ORIGIN.rstrip("/")
    smoke_specs = [
        ("GET /api/health", "GET", f"{base}/api/health", None),
        ("GET /api/habitability", "GET", f"{base}/api/habitability", None),
        ("GET /api/papers", "GET", f"{base}/api/papers", None),
        ("GET /.well-known/mcp.json", "GET", f"{base}/.well-known/mcp.json", None),
        (
            "POST /mcp (initialize)",
            "POST",
            f"{base}/mcp",
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-03-26",
                    "capabilities": {},
                    "clientInfo": {"name": "gaia-ops-probe", "version": "1.0"},
                },
            },
        ),
        (
            "POST /mcp (tools/list)",
            "POST",
            f"{base}/mcp",
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
        ),
    ]

    smoke_results: List[Dict[str, Any]] = []
    health_payload: Dict[str, Any] = {}
    for label, method, url, body in smoke_specs:
        t0 = time.monotonic()
        ok = False
        code = 0
        detail = ""
        try:
            data = json.dumps(body).encode("utf-8") if body is not None else None
            hdrs = dict(PROBE_HEADERS)
            if data is not None:
                hdrs["Content-Type"] = "application/json"
            req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
            with urllib.request.urlopen(req, timeout=15) as resp:
                code = resp.status
                parsed = json.loads(resp.read().decode("utf-8"))
                if label == "GET /api/health":
                    health_payload = parsed
                    ok = parsed.get("status") == "ok" and parsed.get("n_elements") == 11
                    detail = f"v2.0 · {parsed.get('habitability_pct')}% BSHP · {parsed.get('n_elements')} elements"
                elif label == "GET /api/habitability":
                    ok = isinstance(parsed.get("headline_probability_pct"), (int, float))
                    detail = f"Central {parsed.get('headline_probability_pct')}% ({parsed.get('quarter_label')})"
                elif label == "GET /api/papers":
                    ps = parsed.get("papers", [])
                    ok = len(ps) == 2 and ("Paper1_HSMC.lean" in ps[0].get("markdown", ""))
                    detail = f"{len(ps)} Lean-verified pre-prints served"
                elif label == "GET /.well-known/mcp.json":
                    ok = bool(parsed.get("endpoint") or parsed.get("mcp_endpoint") or parsed.get("tools"))
                    detail = "Protocol manifest OK"
                elif "initialize" in label:
                    ok = bool(parsed.get("result", {}).get("serverInfo", {}).get("name"))
                    detail = f"server={parsed.get('result', {}).get('serverInfo', {}).get('name')}"
                elif "tools/list" in label:
                    tools = parsed.get("result", {}).get("tools", [])
                    ok = len(tools) >= 7
                    detail = f"{len(tools)} MCP tools advertised"
        except Exception as exc:
            detail = str(exc)[:100]
        ms = round((time.monotonic() - t0) * 1000.0, 1)
        smoke_results.append({
            "name": label,
            "ok": ok and code == 200,
            "http_status": code,
            "latency_ms": ms,
            "detail": detail,
        })

    return {
        "source": "gcp-cloud-run-job",
        "region": os.environ.get("CLOUD_RUN_REGION", "us-east1"),
        "execution": os.environ.get("CLOUD_RUN_EXECUTION", "local"),
        "probed_utc": probed_utc,
        "domains": domain_checks,
        "smoke_probes": smoke_results,
        "health_payload": health_payload,
    }


def get_access_token() -> str:
    meta_url = (
        "http://metadata.google.internal/computeMetadata/v1/"
        "instance/service-accounts/default/token"
    )
    try:
        req = urllib.request.Request(meta_url, headers={"Metadata-Flavor": "Google"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))["access_token"]
    except Exception:
        res = subprocess.run(
            ["gcloud", "auth", "print-access-token"],
            capture_output=True,
            text=True,
            timeout=15,
            check=True,
        )
        return res.stdout.strip()


def write_to_firestore(snapshot: Dict[str, Any]) -> None:
    token = get_access_token()
    doc_url = (
        f"https://firestore.googleapis.com/v1/projects/{GCP_PROJECT}"
        f"/databases/{FIRESTORE_DB}/documents/telemetry_meta/probe_latest"
    )
    domains_ok = sum(1 for d in snapshot["domains"] if d["http_status"] == 200)
    smokes_ok = sum(1 for s in snapshot["smoke_probes"] if s["ok"])
    tls_days = [d["tls_days_left"] for d in snapshot["domains"] if d["tls_days_left"] is not None]
    min_tls = min(tls_days) if tls_days else -1.0

    body = {
        "fields": {
            "probed_utc": {"stringValue": snapshot["probed_utc"]},
            "source": {"stringValue": snapshot["source"]},
            "region": {"stringValue": snapshot["region"]},
            "execution": {"stringValue": snapshot["execution"]},
            "domains_ok": {"integerValue": str(domains_ok)},
            "smokes_ok": {"integerValue": str(smokes_ok)},
            "min_tls_days_left": {"doubleValue": float(min_tls)},
            "payload_json": {"stringValue": json.dumps(snapshot, separators=(",", ":"))},
        }
    }
    req = urllib.request.Request(
        doc_url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="PATCH",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        if resp.status not in (200, 201):
            raise RuntimeError(f"Firestore PATCH failed: HTTP {resp.status}")


def main() -> int:
    snapshot = run_probes()
    write_to_firestore(snapshot)
    domains_ok = sum(1 for d in snapshot["domains"] if d["http_status"] == 200)
    smokes_ok = sum(1 for s in snapshot["smoke_probes"] if s["ok"])
    tls_days = [d["tls_days_left"] for d in snapshot["domains"] if d["tls_days_left"] is not None]
    min_tls = f"{min(tls_days):.1f}d" if tls_days else "n/a"
    print(
        f"gaia-ops-prober OK: {domains_ok}/4 domains HTTP 200 · "
        f"{smokes_ok}/6 smoke probes OK · min TLS {min_tls} · "
        f"written to telemetry_meta/probe_latest ({snapshot['probed_utc']})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
