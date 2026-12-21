#!/usr/bin/env python3
"""Pretend to be the ESP32 drain sensor (no hardware needed): posts water-level readings for one inlet.

    SENSOR_TOKEN=... python3 scripts/fake_sensor.py --api http://127.0.0.1:8000 --inlet inlet_52
    SENSOR_TOKEN=... python3 scripts/fake_sensor.py --api https://prithvi-ai-api.onrender.com --pattern block --interval 5

Patterns:
  rise    water rises from 2 cm to 40 cm over --count readings (crosses the 20 cm "blocked" threshold half way)
  block   two dry readings, then standing water (35 cm) from then on
  clear   a single 2 cm reading (the inlet drains again)
Stdlib only. The token is read from the SENSOR_TOKEN env var (or --token); it is never printed.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone


def levels(pattern: str, count: int) -> list[float]:
    if pattern == "clear":
        return [2.0]
    if pattern == "block":
        return [2.0, 3.0] + [35.0] * max(1, count - 2)
    step = (40.0 - 2.0) / max(1, count - 1)
    return [round(2.0 + i * step, 1) for i in range(count)]


def post(api: str, token: str, sensor_id: str, inlet: str, level: float, timeout: float = 70.0) -> tuple[int, dict]:
    body = {"sensor_id": sensor_id, "inlet_id": inlet, "water_level_cm": level,
            "ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    req = urllib.request.Request(f"{api.rstrip('/')}/api/v1/sensors/reading", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-Sensor-Token": token})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 - user-supplied API URL
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as exc:
        return exc.code, {"detail": exc.read()[:200].decode("utf-8", "replace")}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--api", default="http://127.0.0.1:8000")
    ap.add_argument("--token", default=os.environ.get("SENSOR_TOKEN", ""))
    ap.add_argument("--sensor-id", default="fake-esp32-01")
    ap.add_argument("--inlet", default="inlet_52")
    ap.add_argument("--pattern", choices=["rise", "block", "clear"], default="rise")
    ap.add_argument("--count", type=int, default=8)
    ap.add_argument("--interval", type=float, default=10.0, help="seconds between readings (the ESP32 uses 10)")
    a = ap.parse_args(argv)
    if not a.token:
        print("Set SENSOR_TOKEN (same value as on the server) or pass --token.", file=sys.stderr)
        return 2
    seq = levels(a.pattern, a.count)
    for i, lvl in enumerate(seq):
        code, out = post(a.api, a.token, a.sensor_id, a.inlet, lvl)
        state = "BLOCKED" if out.get("blocked") else "ok" if code == 201 else out.get("detail", "")
        print(f"[{i + 1}/{len(seq)}] {a.inlet} water {lvl:5.1f} cm -> HTTP {code} {state}")
        if code in (401, 422, 503):
            return 1
        if i < len(seq) - 1:
            time.sleep(a.interval)
    return 0


if __name__ == "__main__":
    sys.exit(main())
