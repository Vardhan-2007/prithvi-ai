"""IoT drain sensors (proof of the future vision): water-level readings at drain inlets.

A sensor (ESP32 + HC-SR04 ultrasonic, see hardware/esp32_drain_sensor/, or scripts/fake_sensor.py for the demo) posts
    POST /api/v1/sensors/reading   header X-Sensor-Token: <SENSOR_TOKEN>   {sensor_id, inlet_id, water_level_cm, ts}
A FRESH reading (received in the last SENSOR_STALE_MIN minutes) at or above SENSOR_BLOCKED_CM marks that inlet as
blocked in the next scenario, unless the user set that inlet by hand. Readings live in memory only (a restart clears
them). Without SENSOR_TOKEN set on the server, ingest is disabled.

The threshold is an assumption: standing water at an inlet means it is not draining, but how deep is "blocked" depends
on the inlet and where the sensor is mounted. Calibrate it in the field.
"""
from __future__ import annotations

import hmac
import os
import threading
import time
from datetime import datetime, timezone

DEFAULT_BLOCKED_CM = 20.0
DEFAULT_STALE_MIN = 30.0
MAX_SENSORS = 200

_LOCK = threading.Lock()
_LATEST: dict[str, dict] = {}   # sensor_id -> latest reading


class SensorAuthError(Exception):
    pass


class SensorIngestDisabled(Exception):
    pass


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default


def threshold_cm() -> float:
    return _env_float("SENSOR_BLOCKED_CM", DEFAULT_BLOCKED_CM)


def stale_after_s() -> float:
    return _env_float("SENSOR_STALE_MIN", DEFAULT_STALE_MIN) * 60


def check_token(given: str | None) -> None:
    expected = os.environ.get("SENSOR_TOKEN", "")
    if not expected:
        raise SensorIngestDisabled("sensor ingest is disabled on this server (SENSOR_TOKEN is not set)")
    if not given or not hmac.compare_digest(given.encode(), expected.encode()):
        raise SensorAuthError("missing or wrong X-Sensor-Token")


def record(sensor_id: str, inlet_id: str, water_level_cm: float, ts: str | None, clock=time.time) -> dict:
    now = clock()
    r = {"sensor_id": sensor_id, "inlet_id": inlet_id, "water_level_cm": round(float(water_level_cm), 1), "ts": ts,
         "received_at": datetime.fromtimestamp(now, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "_t": now}
    with _LOCK:
        if sensor_id not in _LATEST and len(_LATEST) >= MAX_SENSORS:
            oldest = min(_LATEST, key=lambda k: _LATEST[k]["_t"])
            del _LATEST[oldest]
        _LATEST[sensor_id] = r
    return _public(r, now)


def _public(r: dict, now: float) -> dict:
    stale = now - r["_t"] > stale_after_s()
    blocked = not stale and r["water_level_cm"] >= threshold_cm()
    return {k: v for k, v in r.items() if k != "_t"} | {"stale": stale, "blocked": blocked}


def latest(clock=time.time) -> list[dict]:
    now = clock()
    with _LOCK:
        rows = list(_LATEST.values())
    return sorted((_public(r, now) for r in rows), key=lambda r: r["sensor_id"])


def blocked_inlets(clock=time.time) -> dict[str, str]:
    """{inlet_id: "blocked"} for every inlet whose sensor has a fresh reading at or above the threshold."""
    return {r["inlet_id"]: "blocked" for r in latest(clock) if r["blocked"]}


def clear() -> None:
    with _LOCK:
        _LATEST.clear()
