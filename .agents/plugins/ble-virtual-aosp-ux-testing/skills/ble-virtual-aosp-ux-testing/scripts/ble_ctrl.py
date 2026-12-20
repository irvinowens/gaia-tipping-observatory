#!/usr/bin/env python3
"""
CLI client for the Virtual BLE L2CAP-over-TCP peripheral fault-injection control socket.

Examples:
  python3 ble_ctrl.py STATUS
  python3 ble_ctrl.py FAULT GATT133 2
  python3 ble_ctrl.py FAULT DROP_AFTER_READ 2
  python3 ble_ctrl.py RSSI -84
  python3 ble_ctrl.py MODE LEGACY
  python3 ble_ctrl.py FAULT CLEAR
"""

from __future__ import annotations

import argparse
import socket
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description="Send a control command to a virtual BLE L2CAP peripheral.")
    parser.add_argument("--host", default="127.0.0.1", help="Control socket host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=9401, help="Control socket port (default: 9401)")
    parser.add_argument("--timeout", type=float, default=2.0, help="Socket timeout in seconds")
    parser.add_argument("command", nargs="+", help="Command tokens (e.g. STATUS, FAULT GATT133 2, FAULT CLEAR)")
    args = parser.parse_args()

    payload = (" ".join(args.command).strip() + "\n").encode("utf-8")
    try:
        with socket.create_connection((args.host, args.port), timeout=args.timeout) as sock:
            sock.settimeout(args.timeout)
            sock.sendall(payload)
            response = sock.recv(4096).decode("utf-8", errors="replace").strip()
    except OSError as exc:
        print(f"ERROR connecting to virtual BLE control socket {args.host}:{args.port}: {exc}", file=sys.stderr)
        return 1

    print(response)
    return 0 if response.startswith("OK") else 2


if __name__ == "__main__":
    raise SystemExit(main())
