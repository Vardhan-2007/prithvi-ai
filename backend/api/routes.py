from __future__ import annotations

import asyncio
from datetime import date

from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from config import AREA_ID, VERSION
from models.schemas import AgentRequest, AssistantRequest, NotifyRequest, ScenarioRequest, SensorReading
from services import agent, assistant, forecast, replay, scenarios, sensors, watsonx
from services.data import dataset, xy_to_lonlat, zones_geojson

router = APIRouter()
_SIM_LOCK = asyncio.Lock()


def _area(area_id: str) -> dict:
    if area_id != AREA_ID:
        raise HTTPException(404, f"unknown area '{area_id}'")
    return dataset()


def _scn(sid: str) -> dict:
    rec = scenarios.get(sid)
    if not rec:
        raise HTTPException(404, f"unknown scenario '{sid}'")
    return rec


@router.get("/health")
def health():
    return {"status": "ok", "version": VERSION}


@router.get("/api/v1/ai/status")
def ai_status():
    """Which AI provider answers: IBM watsonx.ai (keys set on the server) or the local engines. Never returns secrets."""
    return watsonx.status()


@router.get("/api/v1/areas")
def areas():
    ds = dataset()
    return [{"id": ds["meta"]["area_id"], "name": ds["meta"]["name"], "bbox": ds["meta"]["bbox"], "zones": len(ds["zones"]["zones"]),
             "statement": ds["meta"]["statement"]}]


@router.get("/api/v1/areas/{area_id}/layers")
def layers(area_id: str):
    return _area(area_id)["layers"]


@router.get("/api/v1/areas/{area_id}/baseline")
def baseline(area_id: str):
    ds = _area(area_id)
    b = scenarios.baseline()
    return {"data_status": "simulated_scenario", "scenario": b["scenario"], "mean_index": b["mean_index"], "band_counts": b["band_counts"],
            "assumptions": scenarios.ASSUMPTIONS, "geojson": zones_geojson(ds, b)}


@router.get("/api/v1/areas/{area_id}/facilities")
def facilities(area_id: str):
    ds = _area(area_id)
    return {"data_status": "observed", "attribution": "(c) OpenStreetMap contributors, ODbL", "items": [
        {**f, "lonlat": [ds["meta"]["origin"]["lon"] + f["x"] / ds["meta"]["m_per_deg"]["lon"], ds["meta"]["origin"]["lat"] + f["y"] / ds["meta"]["m_per_deg"]["lat"]]}
        for f in ds["facilities"]]}


def pilot_centre(ds: dict) -> tuple[float, float]:
    w, s, e, n = ds["meta"]["bbox"]
    return (s + n) / 2, (w + e) / 2


@router.get("/api/v1/areas/{area_id}/forecast")
async def area_forecast(area_id: str, hours: int = Query(default=24)):
    """Live mode: next `hours` of hourly rain for the pilot from the Open-Meteo ensemble, as three storms
    (low / likely / high = ensemble members at the 10th / 50th / 90th percentile of total rain). Cached for 1 h.
    A forecast-driven SCENARIO input - not an official forecast or warning."""
    ds = _area(area_id)
    if hours not in forecast.ALLOWED_HOURS:
        raise HTTPException(422, f"hours must be one of {list(forecast.ALLOWED_HOURS)}")
    lat, lon = pilot_centre(ds)
    try:
        out = await run_in_threadpool(forecast.live_forecast, lat, lon, hours)
    except forecast.ForecastUnavailable as exc:
        raise HTTPException(503, f"live forecast unavailable: {exc}. The what-if mode still works.") from exc
    return {"area_id": area_id, "centre": {"lat": round(lat, 5), "lon": round(lon, 5)}, **out}


@router.get("/api/v1/areas/{area_id}/replay")
async def area_replay(area_id: str, day: str = Query(alias="date", pattern=r"^\d{4}-\d{2}-\d{2}$")):
    """Storm replay: hourly rain at the pilot for one past local day - the day-ahead forecast as issued and the
    (model-based) rain that fell - to run through the flood model and compare with observed reports."""
    ds = _area(area_id)
    try:
        d = date.fromisoformat(day)
    except ValueError as exc:
        raise HTTPException(422, "date must be YYYY-MM-DD") from exc
    lat, lon = pilot_centre(ds)
    try:
        out = await run_in_threadpool(replay.replay_rain, lat, lon, d, date.today())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except replay.ReplayUnavailable as exc:
        raise HTTPException(503, f"replay unavailable: {exc}") from exc
    return {"area_id": area_id, **out}


@router.post("/api/v1/scenarios", status_code=201)
async def create_scenario(req: ScenarioRequest):
    ds = _area(req.area_id)
    known = {i["id"] for i in ds["inlets"]}
    unknown = sorted(set(req.overrides) - known)
    if unknown:
        raise HTTPException(422, f"unknown inlet id(s) in overrides: {', '.join(unknown[:5])}")
    if req.simulate and req.rainfall_scenario.duration_hours > 12:
        raise HTTPException(422, "simulate=true supports durations up to 12 h")
    keys = ("scenario_id", "status", "data_status", "score_stage", "summary", "mean_index", "baseline_mean_index", "band_counts", "assumptions",
            "sensor_blocked_inlets", "results_geojson_url")
    if req.simulate:
        # the reference solver takes ~10 s of CPU: run one at a time so a burst of requests cannot exhaust a small host
        if _SIM_LOCK.locked():
            raise HTTPException(429, "the reference solver is busy; retry in a few seconds", headers={"Retry-After": "10"})
        rec = scenarios.create(req)
        async with _SIM_LOCK:
            sim = await run_in_threadpool(scenarios.simulate, rec["core"], rec["result"])
        scenarios.finalize(rec, sim.pop("_zone_water"))
        out = {k: rec[k] for k in keys}
        out["simulation"] = sim
        out["zones"] = [{"zone_id": z["zone_id"], "risk_index": round(z["risk_index"], 2), "band": z["band"], "water": round(z["factors"]["water"], 4)}
                        for z in rec["result"]["zones"]]
        return out
    rec = scenarios.create(req)
    return {k: rec[k] for k in keys}


@router.get("/api/v1/scenarios/{sid}")
def get_scenario(sid: str):
    rec = _scn(sid)
    return {k: rec[k] for k in ("scenario_id", "status", "data_status", "score_stage", "request", "summary", "mean_index", "baseline_mean_index", "band_counts", "assumptions")}


@router.get("/api/v1/scenarios/{sid}/geojson")
def scenario_geojson(sid: str):
    rec = _scn(sid)
    return zones_geojson(dataset(), rec["result"], scenarios.baseline_for(rec["result"]))


@router.get("/api/v1/scenarios/{sid}/compare")
def compare(sid: str):
    rec = _scn(sid)
    s = rec["result"]
    b = scenarios.baseline_for(s)
    order = ["lower", "moderate", "higher", "highest"]
    moved = [{"zone_id": zs["zone_id"], "from": zb["band"], "to": zs["band"], "delta": round(zs["risk_index"] - zb["risk_index"], 2)}
             for zb, zs in zip(b["zones"], s["zones"]) if zs["band"] != zb["band"]]
    return {"scenario_id": sid, "data_status": "simulated_scenario", "score_stage": s.get("stage", "provisional"),
            "baseline": {"mean_index": b["mean_index"], "band_counts": b["band_counts"]}, "scenario": {"mean_index": s["mean_index"], "band_counts": s["band_counts"]},
            "zones_changed_band": len(moved), "zones_moved_up": sum(1 for m in moved if order.index(m["to"]) > order.index(m["from"])),
            "changed": moved[:200], "assumptions": scenarios.ASSUMPTIONS}


@router.get("/api/v1/zones/{zone_id}/explanation")
def explanation(zone_id: str, scenario_id: str | None = Query(default=None)):
    ds = dataset()
    rec = _scn(scenario_id) if scenario_id else None
    res = rec["result"] if rec else scenarios.baseline()
    ids = [z["id"] for z in ds["zones"]["zones"]]
    if zone_id not in ids:
        raise HTTPException(404, f"unknown zone '{zone_id}'")
    i = ids.index(zone_id)
    z, r, b = ds["zones"]["zones"][i], res["zones"][i], scenarios.baseline_for(res)["zones"][i]
    sc = res["scenario"]
    lvl = lambda v: "high" if v >= 0.66 else "low" if v <= 0.33 else "moderate"  # noqa: E731
    sentences = [
        f"The terrain indicator is {lvl(r['factors']['terrain'])} ({r['factors']['terrain']:.2f}) relative to the pilot area (mean elevation {z['mean_elev']:.1f} m).",
        (f"Simulated water factor W is {r['factors']['water']:.2f} from this scenario's own flood run; rain "
         f"({sc['rainfall_mm']:.0f} mm over {sc['duration_h']:g} h) and blocked drains act through it."
         if res.get("stage") == "final" else
         f"The rainfall scenario is {sc['rainfall_mm']:.0f} mm over {sc['duration_h']:g} h (about {res['intensity_mm_h']:.0f} mm/h); a user-chosen input."),
        f"{r['open_inlets']} of {r['total_inlets']} nearby proxy drain inlets are open; local drainage capacity is {r['drain_capacity'] * 100:.0f}%.",
        f"The zone contains {z['n_buildings']} mapped buildings, {z['road_m']:.0f} m of road and {sum(z['facilities'].values())} mapped critical facilities.",
    ]
    return {"zone_id": zone_id, "risk_index": round(r["risk_index"], 2), "baseline_index": round(b["risk_index"], 2), "band": r["band"],
            "label": {"lower": "Lower relative index", "moderate": "Moderate relative index", "higher": "Higher relative index", "highest": "Highest relative index"}[r["band"]],
            "factors": {k: round(v, 3) for k, v in r["factors"].items()}, "contributions": {k: round(v, 2) for k, v in r["contributions"].items()},
            "score_stage": res.get("stage", "provisional"),
            "explanation": sentences, "status": "indicative scenario; not a validated flood probability"}


@router.post("/api/v1/assistant/query")
def assistant_query(req: AssistantRequest):
    """Cited answer. With IBM watsonx.ai keys on the server: Granite RAG over the BM25 sources (mode=granite-rag);
    otherwise, or on any watsonx failure, the extractive answer (mode=extractive)."""
    return assistant.ask(req.query, req.live_context, req.answer_language)


@router.post("/api/v1/agent/run")
async def agent_run(req: AgentRequest):
    """Flood Ops agent morning check: forecast -> one flood-model run -> top zones -> brief -> DEMO alert log.
    IBM Granite tool calling when watsonx keys are set on the server, otherwise a fixed offline plan. Returns the step trace."""
    _area(req.area_id)
    if agent._RUN_LOCK.locked():
        raise HTTPException(429, "the agent is already running a check; retry in a few seconds", headers={"Retry-After": "15"})
    async with agent._RUN_LOCK:
        return await agent.run(req.area_id, req.hours, req.language, sim_lock=_SIM_LOCK)


@router.get("/api/v1/agent/alerts")
def agent_alerts():
    """DEMO alert log written by the agent's notify tool. Nothing here was sent as SMS or any other message."""
    return {"demo": True, "sent": False, "alerts": agent.alerts()}


@router.get("/api/v1/scenarios/{sid}/top_zones")
def scenario_top_zones(sid: str, n: int = Query(default=5, ge=1, le=8)):
    """Highest-index zones of a scenario with nearest street, nearby facilities, blocked proxy inlets and the main reason
    (the agent's top_zones tool, also used by the watsonx Orchestrate tool spec)."""
    return {"scenario_id": sid, "zones": agent.top_zones_for(_scn(sid), n), "status": "indicative planning index, not a flood probability"}


@router.post("/api/v1/agent/notify", status_code=201)
def agent_notify(req: NotifyRequest):
    """DEMO ONLY: add an alert to the in-app log (the agent's notify tool). No SMS or message is sent."""
    return {**agent.log_alert(req.ward, req.message), "note": "DEMO: written to the in-app alert log only; nothing was sent"}


@router.post("/api/v1/sensors/reading", status_code=201)
def sensor_reading(r: SensorReading, x_sensor_token: str | None = Header(default=None)):
    """Water level at a drain inlet from an IoT sensor (shared secret in X-Sensor-Token, set by SENSOR_TOKEN on the server).
    A fresh reading at or above the threshold marks the inlet blocked in the next scenario."""
    try:
        sensors.check_token(x_sensor_token)
    except sensors.SensorIngestDisabled as exc:
        raise HTTPException(503, str(exc)) from exc
    except sensors.SensorAuthError as exc:
        raise HTTPException(401, str(exc)) from exc
    if r.inlet_id not in {i["id"] for i in dataset()["inlets"]}:
        raise HTTPException(422, f"unknown inlet '{r.inlet_id}'")
    return {**sensors.record(r.sensor_id, r.inlet_id, r.water_level_cm, r.ts), "threshold_cm": sensors.threshold_cm()}


@router.get("/api/v1/sensors")
def sensor_list():
    """Latest reading per sensor, with the inlet's position, whether it counts as blocked, and whether it is stale."""
    ds = dataset()
    pos = {i["id"]: i for i in ds["inlets"]}
    rows = [{**r, "lonlat": xy_to_lonlat(ds, pos[r["inlet_id"]]["x"], pos[r["inlet_id"]]["y"])} for r in sensors.latest() if r["inlet_id"] in pos]
    return {"threshold_cm": sensors.threshold_cm(), "stale_after_min": sensors.stale_after_s() / 60, "sensors": rows,
            "status": "prototype IoT feed; readings are kept in memory only; the blocked threshold is an assumption"}
