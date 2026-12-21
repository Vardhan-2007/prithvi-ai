"""IoT drain sensors: shared-secret ingest, latest readings, threshold and staleness, and blocked inlets feeding the
next scenario (no hardware, no network)."""
import pytest
from fastapi.testclient import TestClient

from main import app
from services import sensors

c = TestClient(app)
BODY = {"rainfall_scenario": {"kind": "user_defined", "value": 100, "duration_hours": 6}}
TOKEN = {"X-Sensor-Token": "s3cret"}


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setenv("SENSOR_TOKEN", "s3cret")
    monkeypatch.delenv("SENSOR_BLOCKED_CM", raising=False)
    sensors.clear()
    yield
    sensors.clear()


def post(level, inlet="inlet_52", sid="esp32-01", headers=TOKEN):
    return c.post("/api/v1/sensors/reading", headers=headers,
                  json={"sensor_id": sid, "inlet_id": inlet, "water_level_cm": level, "ts": "2026-12-21T09:00:00+05:30"})


def test_ingest_needs_the_shared_secret(monkeypatch):
    assert post(5, headers={}).status_code == 401
    assert post(5, headers={"X-Sensor-Token": "wrong"}).status_code == 401
    monkeypatch.delenv("SENSOR_TOKEN")
    r = post(5)
    assert r.status_code == 503 and "SENSOR_TOKEN" in r.json()["detail"]
    assert c.get("/api/v1/sensors").json()["sensors"] == []


def test_validation():
    assert post(5, inlet="inlet_999").status_code == 422
    assert post(-1).status_code == 422 and post(900).status_code == 422
    assert post(5, sid="bad id!").status_code == 422


def test_latest_reading_per_sensor_with_position_and_blocked_flag():
    assert post(4).status_code == 201
    r = post(35)
    assert r.status_code == 201 and r.json()["blocked"] is True and r.json()["threshold_cm"] == 20.0
    post(2, inlet="inlet_48", sid="esp32-02")
    out = c.get("/api/v1/sensors").json()
    rows = {s["sensor_id"]: s for s in out["sensors"]}
    assert set(rows) == {"esp32-01", "esp32-02"} and rows["esp32-01"]["water_level_cm"] == 35.0
    assert rows["esp32-01"]["blocked"] and not rows["esp32-02"]["blocked"]
    assert len(rows["esp32-01"]["lonlat"]) == 2 and "assumption" in out["status"]


def test_threshold_is_configurable(monkeypatch):
    monkeypatch.setenv("SENSOR_BLOCKED_CM", "50")
    assert post(35).json()["blocked"] is False


def test_stale_readings_do_not_block():
    t = [1_000_000.0]
    sensors.record("esp32-01", "inlet_52", 40, None, clock=lambda: t[0])
    assert sensors.blocked_inlets(clock=lambda: t[0] + 60) == {"inlet_52": "blocked"}
    assert sensors.blocked_inlets(clock=lambda: t[0] + 31 * 60) == {}
    assert sensors.latest(clock=lambda: t[0] + 31 * 60)[0]["stale"] is True


def test_blocked_sensor_blocks_the_inlet_in_the_next_scenario():
    before = c.post("/api/v1/scenarios", json=BODY).json()
    assert before["sensor_blocked_inlets"] == []
    post(30)
    after = c.post("/api/v1/scenarios", json=BODY).json()
    assert after["sensor_blocked_inlets"] == ["inlet_52"]
    assert any("Drain sensors reported standing water at inlet_52" in a for a in after["assumptions"])
    assert after["mean_index"] >= before["mean_index"]
    from services import scenarios
    assert scenarios.get(after["scenario_id"])["core"]["overrides"]["inlet_52"] == "blocked"


def test_a_manual_override_wins_over_the_sensor():
    post(30)
    r = c.post("/api/v1/scenarios", json={**BODY, "overrides": {"inlet_52": "cleared"}}).json()
    assert r["sensor_blocked_inlets"] == []
    from services import scenarios
    assert scenarios.get(r["scenario_id"])["core"]["overrides"] == {"inlet_52": "cleared"}


def test_fake_sensor_script_patterns_and_post(monkeypatch):
    """scripts/fake_sensor.py: level patterns, and one real POST through the API (urlopen routed to the test client)."""
    import importlib.util
    import io
    from pathlib import Path

    spec = importlib.util.spec_from_file_location("fake_sensor", Path(__file__).resolve().parents[2] / "scripts" / "fake_sensor.py")
    fs = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fs)
    rise = fs.levels("rise", 8)
    assert rise[0] == 2.0 and rise[-1] == 40.0 and rise == sorted(rise)
    assert fs.levels("block", 4) == [2.0, 3.0, 35.0, 35.0] and fs.levels("clear", 9) == [2.0]

    class Resp(io.BytesIO):
        def __init__(self, r):
            super().__init__(r.content)
            self.status = r.status_code

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen(req, timeout):
        r = c.post(req.full_url.replace("http://api", ""), content=req.data, headers=dict(req.header_items()))
        if r.status_code >= 400:
            raise fs.urllib.error.HTTPError(req.full_url, r.status_code, "err", {}, io.BytesIO(r.content))
        return Resp(r)

    monkeypatch.setattr(fs.urllib.request, "urlopen", urlopen)
    assert fs.main(["--api", "http://api", "--token", "s3cret", "--pattern", "block", "--count", "3", "--interval", "0"]) == 0
    assert sensors.blocked_inlets() == {"inlet_52": "blocked"}
    assert fs.main(["--api", "http://api", "--token", "wrong", "--pattern", "clear"]) == 1
    monkeypatch.delenv("SENSOR_TOKEN")
    assert fs.main(["--api", "http://api", "--pattern", "clear"]) == 2
