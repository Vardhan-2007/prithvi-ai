"""Flood Ops agent: offline plan, Granite tool calling, trace shape, step cap, one solver run, fallbacks (all mocked)."""
import asyncio

import pytest
from fastapi.testclient import TestClient

from services import agent, forecast, scenarios, watsonx as wx

ENV = {"WATSONX_APIKEY": "k", "WATSONX_PROJECT_ID": "p"}


def fake_forecast(total_likely=60.0, total_high=140.0):
    def series(total):  # 24 h: rain falls in hours 14..19
        per = total / 6
        return [per if 14 <= h < 20 else 0.0 for h in range(24)]

    def live(lat, lon, hours):
        cases = {k: {"hyetograph_mm": series(t), "total_mm": t, "peak_mm_h": round(t / 6, 1), "member_rank": 1}
                 for k, t in (("low", 5.0), ("likely", total_likely), ("high", total_high))}
        return {"status": "forecast_driven_scenario", "source": {"name": "test ensemble"}, "start_utc": "2026-12-21T00:00",
                "hours": hours, "members": 51, "cases": cases, "range_mm": {"min": 0, "max": total_high}}
    return live


@pytest.fixture
def mocks(monkeypatch):
    calls = {"sim": 0}

    def fake_sim(core, res):
        calls["sim"] += 1
        return {"status": "uncalibrated_scenario_output", "_zone_water": [0.3] * len(res["zones"]), "peak_flooded_ha": 4.2}

    monkeypatch.setattr(forecast, "live_forecast", fake_forecast())
    monkeypatch.setattr(scenarios, "simulate", fake_sim)
    agent.ALERTS.clear()
    return calls


class FakeWx(wx.WatsonxClient):
    def __init__(self, script, fail_after=None):
        super().__init__(env=ENV)
        self.script, self.fail_after, self.sent = list(script), fail_after, []

    def chat(self, messages, **kw):
        self.sent.append({"messages": [dict(m) for m in messages], **kw})
        if self.fail_after is not None and len(self.sent) > self.fail_after:
            raise wx.WatsonxUnavailable("HTTP 503")
        item = self.script.pop(0) if self.script else "DONE"
        if isinstance(item, tuple):
            return {"content": "", "tool_calls": [{"id": "c", "name": item[0], "arguments": item[1]}], "finish_reason": "tool_calls", "model_id": "ibm/granite-4-h-small"}
        return {"content": item, "tool_calls": [], "finish_reason": "stop", "model_id": "ibm/granite-4-h-small"}


def run(**kw):
    kw.setdefault("client", wx.WatsonxClient(env={}))
    return asyncio.run(agent.run("pilot_kakinada_01", kw.pop("hours", 24), kw.pop("language", "en"), sim_lock=kw.pop("lock", asyncio.Lock()), **kw))


def test_offline_plan_runs_every_tool_once_with_a_trace(mocks):
    out = run()
    assert out["mode"] == "offline-plan" and out["model_id"] is None
    assert [s["tool"] for s in out["steps"]] == list(agent.PLAN)
    for i, s in enumerate(out["steps"], 1):
        assert set(s) == {"step", "tool", "input", "output_summary", "by"} and s["step"] == i and s["by"] == "plan"
        assert isinstance(s["output_summary"], str) and len(s["output_summary"]) <= 600
    assert mocks["sim"] == 1 and out["scenario_id"] and not out["what_if_storm"]
    assert len(out["top_zones"]) == 5 and all({"zone_id", "street", "reason", "blocked_inlets", "facilities_nearby"} <= set(z) for z in out["top_zones"])
    assert out["brief"]["by"] == "template" and "not an official IMD warning" in out["brief"]["text"]
    assert out["alerts"][0]["demo"] is True and out["alerts"][0]["sent"] is False and agent.alerts()[0] == out["alerts"][0]


def test_scenario_uses_the_wettest_12h_window_of_the_forecast(mocks):
    out = run()
    rec = scenarios.get(out["scenario_id"])
    assert rec["core"]["duration_h"] == 12 and abs(rec["core"]["rainfall_mm"] - 60.0) < 0.01
    assert rec["score_stage"] == "final"
    assert agent.best_window([0, 1, 5, 5, 0, 9], 2) == (2, [5, 5])
    assert agent.best_window([1, 2], 12) == (0, [1, 2])


def test_dry_or_missing_forecast_uses_the_labelled_what_if_storm(mocks, monkeypatch):
    monkeypatch.setattr(forecast, "live_forecast", fake_forecast(total_likely=0.4, total_high=1.0))
    out = run()
    assert out["what_if_storm"] and any("dry" in n for n in out["notes"]) and "what-if" in out["brief"]["text"]

    def down(*a):
        raise forecast.ForecastUnavailable("network down")
    monkeypatch.setattr(forecast, "live_forecast", down)
    out = run()
    assert out["what_if_storm"] and any("unavailable" in n for n in out["notes"])
    assert scenarios.get(out["scenario_id"])["core"]["rainfall_mm"] == 100.0 and len(out["steps"]) == 5


def test_busy_solver_falls_back_to_the_provisional_score(mocks):
    class Busy:
        def locked(self):
            return True
    out = run(lock=Busy())
    assert mocks["sim"] == 0 and scenarios.get(out["scenario_id"])["score_stage"] == "provisional"
    assert any("busy" in n for n in out["notes"]) and len(out["steps"]) == 5


def test_granite_tool_calling_drives_the_steps_and_writes_the_brief(mocks):
    fake = FakeWx([("get_forecast", {"hours": 24}), ("run_scenario", {"storm": "high"}), ("top_zones", {"n": 3}),
                   ("write_brief", {"language": "te"}), "వర్షం: 140 మి.మీ ... IMD [brief]",
                   ("notify", {"ward": "Ward 12", "message": "Clear inlets on the top street first."})])
    out = run(client=fake, language="te")
    assert out["mode"] == "granite-tool-calling" and out["model_id"] == "ibm/granite-4-h-small"
    assert [s["tool"] for s in out["steps"]] == list(agent.PLAN) and all(s["by"] == "granite" for s in out["steps"])
    assert out["steps"][1]["input"] == {"storm": "high"} and len(out["top_zones"]) == 3
    assert out["brief"] == {"text": "వర్షం: 140 మి.మీ ... IMD [brief]", "language": "te", "by": "granite", "model_id": "ibm/granite-4-h-small"}
    assert out["alerts"][0]["ward"] == "Ward 12" and out["alerts"][0]["sent"] is False
    first = fake.sent[0]
    assert first["tools"] == agent.TOOLS and first["tool_choice_option"] == "auto"
    assert any(m["content"].startswith("TOOL RESULT get_forecast:") for m in fake.sent[1]["messages"] if m["role"] == "user")
    assert all(m["role"] in ("system", "user", "assistant") for c in fake.sent for m in c["messages"])  # no unverified role "tool"
    brief_call = fake.sent[4]["messages"]
    assert "TOOL OUTPUTS" in brief_call[1]["content"] and "Telugu" in brief_call[1]["content"]


def test_step_cap_stops_a_looping_model_and_only_one_solver_run(mocks):
    fake = FakeWx([("run_scenario", {"storm": "likely"})] * 2 + [("get_forecast", {"hours": 24})] * 20)
    out = run(client=fake)
    assert len(out["steps"]) == agent.MAX_STEPS and mocks["sim"] == 1
    assert "already run" in out["steps"][1]["output_summary"]
    assert any("Step limit" in n for n in out["notes"])


def test_granite_failure_midway_is_finished_by_the_plan(mocks):
    fake = FakeWx([("get_forecast", {"hours": 24})], fail_after=1)
    out = run(client=fake)
    assert out["mode"] == "granite+plan" and [s["by"] for s in out["steps"]] == ["granite", "plan", "plan", "plan", "plan"]
    assert out["brief"]["by"] == "template" and any("Granite" in n for n in out["notes"])


def test_unknown_tools_and_arguments_are_ignored(mocks):
    fake = FakeWx([("rm_rf", {}), ("get_forecast", {"hours": 24, "evil": 1})])
    out = run(client=fake)
    assert out["mode"] == "offline-plan"     # the first reply had no known tool, so the plan ran everything
    assert all(s["tool"] in agent.TOOL_FNS for s in out["steps"])


def test_time_limit_stops_the_run(mocks):
    ticks = iter([0, 0, 0, 999, 999, 999, 999, 999, 999, 999, 999, 999])
    out = run(clock=lambda: next(ticks))
    assert len(out["steps"]) < 5 and any("Time limit" in n for n in out["notes"])


def test_telugu_template_brief(mocks):
    out = run(language="te")
    assert out["brief"]["language"] == "te" and "అధికారిక హెచ్చరికల" in out["brief"]["text"]


def test_api_run_and_alert_log(mocks, monkeypatch):
    from main import app
    c = TestClient(app)
    wx.reset(wx.WatsonxClient(env={}))
    try:
        r = c.post("/api/v1/agent/run", json={"hours": 24, "language": "en"})
        assert r.status_code == 200 and r.json()["mode"] == "offline-plan" and len(r.json()["steps"]) == 5
        log = c.get("/api/v1/agent/alerts").json()
        assert log["demo"] is True and log["sent"] is False and log["alerts"]
        assert c.post("/api/v1/agent/run", json={"hours": 12}).status_code == 422

        class Busy:
            def locked(self):
                return True
        monkeypatch.setattr(agent, "_RUN_LOCK", Busy())
        assert c.post("/api/v1/agent/run", json={}).status_code == 429
    finally:
        wx.reset(None)


def test_top_zones_and_notify_endpoints(mocks):
    from main import app
    c = TestClient(app)
    sid = c.post("/api/v1/scenarios", json={"rainfall_scenario": {"kind": "user_defined", "value": 100, "duration_hours": 6},
                                             "drainage_blockage_fraction": 0.25}).json()["scenario_id"]
    z = c.get(f"/api/v1/scenarios/{sid}/top_zones", params={"n": 3}).json()
    assert len(z["zones"]) == 3 and z["zones"][0]["index"] >= z["zones"][-1]["index"] and z["zones"][0]["reason"]
    assert c.get(f"/api/v1/scenarios/{sid}/top_zones", params={"n": 50}).status_code == 422
    assert c.get("/api/v1/scenarios/scn_nope/top_zones").status_code == 404
    r = c.post("/api/v1/agent/notify", json={"ward": "Ward 7", "message": "Clear inlet_52"})
    assert r.status_code == 201 and r.json()["sent"] is False and agent.alerts()[0]["ward"] == "Ward 7"
    assert c.post("/api/v1/agent/notify", json={"ward": "", "message": "x"}).status_code == 422


def test_orchestrate_openapi_spec_matches_the_api():
    """Every operation in integrations/orchestrate/openapi.yaml exists in the FastAPI app with the same method."""
    import re
    from pathlib import Path

    from main import app
    spec = (Path(__file__).resolve().parents[2] / "integrations" / "orchestrate" / "openapi.yaml").read_text()
    ops = re.findall(r"^  (/api/v1/\S+):\n((?:    .*\n|\s*\n)+)", spec, re.M)
    assert ops, "no paths found"
    routes = {(path, m) for path, item in app.openapi()["paths"].items() for m in item}
    seen = 0
    for path, body in ops:
        for method in re.findall(r"^    (get|post):", body, re.M):
            assert (path, method) in routes, f"{method.upper()} {path} is not an API route"
            seen += 1
    assert seen >= 4 and spec.count("operationId:") == seen
