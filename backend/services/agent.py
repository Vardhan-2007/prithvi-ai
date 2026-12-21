"""Flood Ops agent: a step-by-step "morning check" for a ward officer, built from the app's own tools.

    get_forecast(hours)            live ensemble rain (services.forecast)
    run_scenario(storm)            scenario + reference flood solver (one run per request, respects the solver lock)
    top_zones(n)                   highest-index zones with nearest street, nearby facilities and the reason
    write_brief(language)          short ward-officer brief (en/te) written ONLY from the tool outputs
    notify(ward, message)          DEMO ONLY: appends to an in-memory alert log; no SMS or message is sent

With IBM watsonx.ai keys, IBM Granite chooses each tool call (tool calling) and writes the brief. Without keys, or if
Granite fails part-way, a fixed plan runs the same tools in order. Every step is recorded in a trace.

Tool results are passed back to Granite as plain user-message text (not role "tool" messages): IBM's public docs and
SDK do not document the wire format for tool-result messages, and the documented `tool_calls` response is enough for
Granite to pick the next tool.
"""
from __future__ import annotations

import asyncio
import json
import math
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi.concurrency import run_in_threadpool

from services import forecast, scenarios, watsonx
from services.data import dataset

MAX_STEPS = 6
MAX_GRANITE_TURNS = 8
DEADLINE_S = 150.0
SIM_MAX_H = 12
DEFAULT_BLOCKAGE = 0.25            # assumed share of proxy inlets blocked (the app's "Heavy + 25% blocked" preset)
DRY_MM = 5.0                       # a forecast storm below this is "dry": the check runs the what-if storm instead (labelled)
FALLBACK_STORM = {"total_mm": 100.0, "duration_h": 6.0, "label": "what-if storm: 100 mm over 6 h (the app's Heavy preset)"}
NEAR_FACILITY_M = 120              # same as frontend/src/scenarios/engine/brief.ts
STREET_RADIUS_M = 150              # same as frontend/src/scenarios/engine/places.ts
# which sentence of the API's zone explanation explains each factor (terrain, rain/water, drainage, exposure)
REASON_SENTENCE = {"terrain": 0, "rain": 1, "water": 1, "drainage": 2, "exposure": 3}
PLAN = ("get_forecast", "run_scenario", "top_zones", "write_brief", "notify")

ALERTS: "deque[dict]" = deque(maxlen=50)

TOOLS = [
    {"type": "function", "function": {"name": "get_forecast", "description": "Live ensemble rain forecast for the pilot area as low / likely / high storms (mm).",
                                      "parameters": {"type": "object", "properties": {"hours": {"type": "integer", "enum": [24, 48, 72]}}, "required": ["hours"]}}},
    {"type": "function", "function": {"name": "run_scenario", "description": "Run the flood model once for one forecast storm. Call get_forecast first. Only one run is allowed.",
                                      "parameters": {"type": "object", "properties": {"storm": {"type": "string", "enum": ["likely", "high"]}}, "required": ["storm"]}}},
    {"type": "function", "function": {"name": "top_zones", "description": "Highest-index zones from the scenario run, with street, nearby facilities and the main reason.",
                                      "parameters": {"type": "object", "properties": {"n": {"type": "integer", "minimum": 1, "maximum": 8}}, "required": ["n"]}}},
    {"type": "function", "function": {"name": "write_brief", "description": "Write the short ward-officer brief from the tool outputs so far.",
                                      "parameters": {"type": "object", "properties": {"language": {"type": "string", "enum": ["en", "te"]}}, "required": ["language"]}}},
    {"type": "function", "function": {"name": "notify", "description": "DEMO ONLY: add a one-line alert for the ward to the in-app alert log (no SMS is sent).",
                                      "parameters": {"type": "object", "properties": {"ward": {"type": "string"}, "message": {"type": "string"}}, "required": ["ward", "message"]}}},
]

AGENT_PROMPT = """You are the Flood Ops agent of PRITHVI AI, an experimental flood-risk planning prototype for ward officers in Indian towns.
Task: the morning check for the pilot ward. Use the tools in this order, one call per turn:
get_forecast -> run_scenario (storm "likely", or "high" if the high storm is much wetter) -> top_zones (n=5) -> write_brief -> notify.
Rules: call exactly one tool per turn; never call run_scenario twice; do not invent numbers; when notify is done, reply with the word DONE.
Scores are indicative planning indices and simulated water is uncalibrated; this is not an official forecast or warning."""

BRIEF_PROMPT = """Write a short morning brief for a ward officer from the TOOL OUTPUTS JSON only. Do not add facts that are not in it.
Format: one line on the rain (say it is a forecast-driven scenario, or a what-if readiness storm when scenario.what_if_storm is true; never an official IMD warning), then up to 5 numbered lines
"street (zone): what to do", using the reasons, blocked inlets and facilities given. End with one line: "Follow IMD and the district administration for official warnings."
Never give evacuation or personal-safety advice. Plain text, at most 9 lines."""

BRIEF_LANG = {"en": "Write in English.", "te": "Write in Telugu (తెలుగు), simple words. Keep street names, zone ids, inlet ids and numbers as they are."}

TE = {"rain": "వర్షం", "scenario": "సూచన ఆధారిత దృశ్యం, అధికారిక IMD హెచ్చరిక కాదు",
      "whatif": "సన్నద్ధత కోసం ఊహాత్మక వర్షం: సూచనలో వర్షం లేదు లేదా అందుబాటులో లేదు; అధికారిక IMD హెచ్చరిక కాదు",
      "clear": "కాలువ ఇన్‌లెట్లు శుభ్రం చేయండి", "inspect": "తనిఖీ చేయండి", "access": "రోడ్డు ప్రవేశం చూడండి",
      "official": "అధికారిక హెచ్చరికల కోసం IMD మరియు జిల్లా యంత్రాంగాన్ని అనుసరించండి."}


class AgentState:
    def __init__(self, area_id: str, hours: int, language: str, sim_lock: Any):
        self.area_id, self.hours, self.language, self.sim_lock = area_id, hours, language, sim_lock
        self.forecast: dict | None = None
        self.scenario: dict | None = None
        self.scenario_is_what_if = False   # True when the run used the labelled what-if storm (dry or missing forecast)
        self.zones: list[dict] | None = None
        self.brief: dict | None = None
        self.alerts: list[dict] = []
        self.notes: list[str] = []
        self.wx: watsonx.WatsonxClient | None = None


# ---------------------------------------------------------------------------------------------------------------- tools
def _centre(ds: dict) -> tuple[float, float]:
    w, s, e, n = ds["meta"]["bbox"]
    return (s + n) / 2, (w + e) / 2


def best_window(series: list[float], n: int = SIM_MAX_H) -> tuple[int, list[float]]:
    """Start index and values of the n-step window with the most rain (the solver runs at most 12 h)."""
    if len(series) <= n:
        return 0, list(series)
    best, start = -1.0, 0
    for i in range(len(series) - n + 1):
        s = sum(series[i:i + n])
        if s > best:
            best, start = s, i
    return start, list(series[start:start + n])


async def t_get_forecast(st: AgentState, hours: int = 24) -> dict:
    hours = hours if hours in forecast.ALLOWED_HOURS else st.hours
    lat, lon = _centre(dataset())
    try:
        out = await run_in_threadpool(forecast.live_forecast, lat, lon, hours)
    except forecast.ForecastUnavailable as exc:
        st.forecast = {"available": False, "reason": str(exc)}
        st.notes.append(f"Live forecast unavailable ({exc}); the agent uses the {FALLBACK_STORM['label']}.")
        return {"available": False, "reason": str(exc), "fallback": FALLBACK_STORM["label"]}
    st.forecast = {"available": True, **out}
    cases = {k: {"total_mm": v["total_mm"], "peak_mm_h": v["peak_mm_h"]} for k, v in out["cases"].items()}
    return {"available": True, "hours": hours, "start_utc": out["start_utc"], "members": out["members"], "cases": cases,
            "source": out["source"]["name"], "status": "forecast-driven scenario, not an official forecast"}


async def t_run_scenario(st: AgentState, storm: str = "likely") -> dict:
    from models.schemas import ScenarioRequest  # local import: keeps the module importable without the API package

    if st.scenario is not None:
        return {"error": "a scenario was already run in this check (one flood-model run per request)",
                "scenario_id": st.scenario["scenario_id"]}
    storm = storm if storm in ("likely", "high") else "likely"
    case = st.forecast["cases"][storm] if st.forecast and st.forecast.get("available") else None
    if case and case["total_mm"] < DRY_MM:
        st.notes.append(f"The forecast '{storm}' storm is dry ({case['total_mm']} mm in {st.forecast['hours']} h), so this readiness check "
                        f"uses the {FALLBACK_STORM['label']} instead.")
        case = None
    if case:
        start, hy = best_window(case["hyetograph_mm"])
        rain = {"kind": "hyetograph", "hyetograph_mm": hy, "step_hours": 1}
        label = f"forecast '{storm}' storm, wettest {len(hy)} h window (from hour {start})"
    else:
        rain = {"kind": "user_defined", "value": FALLBACK_STORM["total_mm"], "duration_hours": FALLBACK_STORM["duration_h"]}
        label = FALLBACK_STORM["label"]
        st.scenario_is_what_if = True
    req = ScenarioRequest(area_id=st.area_id, name=f"Flood Ops agent: {label}", rainfall_scenario=rain,
                          drainage_blockage_fraction=DEFAULT_BLOCKAGE, simulate=True)
    rec = scenarios.create(req)
    sim = None
    if st.sim_lock.locked():
        st.notes.append("The flood solver was busy, so zones are ranked with the provisional score (no simulated water).")
    else:
        async with st.sim_lock:
            sim = await run_in_threadpool(scenarios.simulate, rec["core"], rec["result"])
        scenarios.finalize(rec, sim.pop("_zone_water"))
    st.scenario = rec
    out = {"scenario_id": rec["scenario_id"], "storm": label, "what_if": st.scenario_is_what_if, "rain_mm": round(rec["core"]["rainfall_mm"], 1),
           "duration_h": rec["core"]["duration_h"], "assumed_blockage": DEFAULT_BLOCKAGE, "score_stage": rec["score_stage"],
           "mean_index": round(rec["mean_index"], 1), "zones_higher_or_highest": rec["summary"]["zones_in_higher_or_highest_band"],
           "sensor_blocked_inlets": rec.get("sensor_blocked_inlets", [])}
    if sim:
        out.update(peak_flooded_ha=sim["peak_flooded_ha"], simulation="uncalibrated scenario output")
    return out


def _seg_dist(px, py, ax, ay, bx, by) -> float:
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = min(1.0, max(0.0, ((px - ax) * dx + (py - ay) * dy) / L)) if L > 0 else 0.0
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def nearest_street(ds: dict, x: float, y: float) -> tuple[str | None, float | None]:
    """Same rule as frontend places.ts nearestStreet: nearest named OSM road segment."""
    best: tuple[str | None, float | None] = (None, None)
    for r in ds["roads"]:
        if not r.get("name"):
            continue
        for (ax, ay), (bx, by) in zip(r["pts"][:-1], r["pts"][1:]):
            d = _seg_dist(x, y, ax, ay, bx, by)
            if best[1] is None or d < best[1]:
                best = (r["name"], d)
    return best


def top_zones_for(rec: dict, n: int = 5) -> list[dict]:
    """Highest-index zones of a stored scenario with nearest street, nearby facilities, blocked inlets and the main reason."""
    from api.routes import explanation  # reuse the API's zone explanation (lazy import avoids a cycle)

    n = max(1, min(8, int(n or 5)))
    ds, res = dataset(), rec["result"]
    zmeta = {z["id"]: z for z in ds["zones"]["zones"]}
    out = []
    for r in sorted(res["zones"], key=lambda r: -r["risk_index"])[:n]:
        z = zmeta[r["zone_id"]]
        name, dist = nearest_street(ds, z["cx"], z["cy"])
        facs = [f["name"] for f in ds["facilities"] if f.get("category") != "other" and f.get("name")
                and math.hypot(f["x"] - z["cx"], f["y"] - z["cy"]) <= NEAR_FACILITY_M]
        blocked = [ds["inlets"][i]["id"] for i, _w in sorted(z["inlets"], key=lambda p: -p[1]) if not res["inlet_open"][i]][:3]
        ex = explanation(r["zone_id"], rec["scenario_id"])
        top = max(ex["contributions"], key=ex["contributions"].get)
        out.append({"zone_id": r["zone_id"], "street": name if dist is not None and dist <= STREET_RADIUS_M else None,
                    "index": round(r["risk_index"], 1), "band": r["band"], "main_factor": top,
                    "reason": ex["explanation"][REASON_SENTENCE.get(top, 0)],
                    "blocked_inlets": blocked, "facilities_nearby": facs[:4]})
    return out


async def t_top_zones(st: AgentState, n: int = 5) -> dict:
    if st.scenario is None:
        return {"error": "run_scenario first"}
    st.zones = top_zones_for(st.scenario, n)
    return {"zones": st.zones, "status": "indicative planning index, not a flood probability"}


def template_brief(st: AgentState, language: str) -> str:
    sc = st.scenario or {}
    core = sc.get("core", {})
    rain = f"{core.get('rainfall_mm', 0):.0f} mm / {core.get('duration_h', 0):g} h"
    what_if = st.scenario_is_what_if
    te = language == "te"

    def place(z: dict) -> str:
        idx = f"{z['index']}" if te else f"index {z['index']}"
        return f"{z['street']} ({z['zone_id']}, {idx})" if z["street"] else f"{z['zone_id']} ({idx})"

    if te:
        lines = [f"{TE['rain']}: {rain} ({TE['whatif'] if what_if else TE['scenario']})."]
    else:
        kind = "what-if readiness storm: the forecast is dry or unavailable" if what_if else "forecast-driven scenario"
        lines = [f"Rain: {rain} ({kind}, not an official IMD warning)."]
    for i, z in enumerate(st.zones or [], 1):
        inlets, facs = ", ".join(z["blocked_inlets"]), ", ".join(z["facilities_nearby"])
        if te:
            act = (f"{TE['clear']} {inlets}; " if inlets else "") + TE["inspect"] + (f"; {TE['access']}: {facs}" if facs else "")
        else:
            act = (f"clear inlets {inlets}; " if inlets else "") + "inspect" + (f"; check road access to {facs}" if facs else "")
        lines.append(f"{i}. {place(z)}: {act}")
    lines.append(TE["official"] if te else "Follow IMD and the district administration for official warnings.")
    return "\n".join(lines)


async def t_write_brief(st: AgentState, language: str | None = None) -> dict:
    lang = language if language in ("en", "te") else st.language
    if st.zones is None:
        return {"error": "top_zones first"}
    if st.wx is not None:
        facts = {"forecast": {k: st.forecast.get(k) for k in ("available", "start_utc", "hours", "reason")} if st.forecast else None,
                 "scenario": {k: st.scenario[k] for k in ("scenario_id", "score_stage", "mean_index")} | {"rain_mm": st.scenario["core"]["rainfall_mm"],
                                                                                                            "duration_h": st.scenario["core"]["duration_h"],
                                                                                                            "what_if_storm": st.scenario_is_what_if},
                 "top_zones": st.zones, "notes": st.notes}
        try:
            out = await run_in_threadpool(lambda: st.wx.chat(
                [{"role": "system", "content": BRIEF_PROMPT},
                 {"role": "user", "content": f"TOOL OUTPUTS:\n{json.dumps(facts, ensure_ascii=False)}\n\n{BRIEF_LANG[lang]}"}],
                max_tokens=500, temperature=0.1))
            st.brief = {"text": out["content"].strip(), "language": lang, "by": "granite", "model_id": out["model_id"]}
            return {"language": lang, "by": "IBM Granite", "lines": len(st.brief["text"].splitlines())}
        except watsonx.WatsonxUnavailable as exc:
            st.notes.append(f"Granite could not write the brief ({str(exc)[:120]}); a template brief is used.")
    st.brief = {"text": template_brief(st, lang), "language": lang, "by": "template", "model_id": None}
    return {"language": lang, "by": "template", "lines": len(st.brief["text"].splitlines())}


def log_alert(ward: str, message: str) -> dict:
    """DEMO ONLY: append an alert to the in-memory log. Nothing is sent."""
    alert = {"ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
             "ward": (ward or dataset()["meta"].get("name", "pilot ward")).strip()[:80], "message": (message or "").strip()[:300],
             "channel": "in-app demo log", "demo": True, "sent": False}
    ALERTS.appendleft(alert)
    return alert


async def t_notify(st: AgentState, ward: str = "", message: str = "") -> dict:
    if not message:
        z = (st.zones or [{}])[0]
        message = f"Morning check: inspect {z.get('street') or z.get('zone_id', 'the top zones')} first; brief ready in PRITHVI AI."
    st.alerts.append(log_alert(ward, message))
    return {"logged": True, "demo": True, "sent": False, "note": "DEMO: written to the in-app alert log only; no SMS or message was sent"}


TOOL_FNS: dict[str, Callable] = {"get_forecast": t_get_forecast, "run_scenario": t_run_scenario, "top_zones": t_top_zones,
                                 "write_brief": t_write_brief, "notify": t_notify}


def _summary(out: dict) -> str:
    s = json.dumps(out, ensure_ascii=False, default=str)
    return s if len(s) <= 600 else s[:597] + "..."


def _plan_args(tool: str, st: AgentState) -> dict:
    return {"get_forecast": {"hours": st.hours}, "run_scenario": {"storm": "likely"}, "top_zones": {"n": 5},
            "write_brief": {"language": st.language}, "notify": {}}[tool]


def _done(st: AgentState, tool: str) -> bool:
    return {"get_forecast": st.forecast is not None, "run_scenario": st.scenario is not None, "top_zones": st.zones is not None,
            "write_brief": st.brief is not None, "notify": bool(st.alerts)}[tool]


# ---------------------------------------------------------------------------------------------------------------- loop
async def run(area_id: str, hours: int, language: str, sim_lock: Any, client: watsonx.WatsonxClient | None = None,
              deadline_s: float = DEADLINE_S, clock: Callable[[], float] = time.monotonic) -> dict:
    wx = client or watsonx.client()
    st = AgentState(area_id, hours, language, sim_lock)
    st.wx = wx if wx.configured() else None
    t0 = clock()
    trace: list[dict] = []
    granite_steps = 0

    async def step(tool: str, args: dict, by: str) -> dict:
        try:
            out = await TOOL_FNS[tool](st, **args)
        except Exception as exc:  # a failing tool must not crash the run
            out = {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}
        trace.append({"step": len(trace) + 1, "tool": tool, "input": args, "output_summary": _summary(out), "by": by})
        return out

    def out_of_time() -> bool:
        return clock() - t0 > deadline_s

    if st.wx is not None:
        msgs: list[dict] = [{"role": "system", "content": AGENT_PROMPT},
                            {"role": "user", "content": f"Start the morning check for area {area_id}: forecast horizon {hours} h, brief language '{language}'."}]
        for _turn in range(MAX_GRANITE_TURNS):
            if len(trace) >= MAX_STEPS or out_of_time():
                break
            try:
                reply = await run_in_threadpool(lambda: wx.chat(msgs, max_tokens=300, temperature=0.0, tools=TOOLS, tool_choice_option="auto"))
            except watsonx.WatsonxUnavailable as exc:
                st.notes.append(f"Granite stopped responding ({str(exc)[:120]}); the offline plan finished the check.")
                break
            calls = [c for c in reply["tool_calls"] if c["name"] in TOOL_FNS]
            if not calls:
                break  # Granite replied in text (DONE or otherwise): finish with the plan if anything is missing
            c = calls[0]
            args = {k: v for k, v in c["arguments"].items() if k in TOOLS[[t["function"]["name"] for t in TOOLS].index(c["name"])]["function"]["parameters"]["properties"]}
            out = await step(c["name"], args, "granite")
            granite_steps += 1
            msgs.append({"role": "assistant", "content": f"Calling {c['name']}({json.dumps(args, ensure_ascii=False)})"})
            msgs.append({"role": "user", "content": f"TOOL RESULT {c['name']}: {_summary(out)}\nNext step (one tool call), or reply DONE."})
            if c["name"] == "notify" and _done(st, "notify"):
                break

    for tool in PLAN:  # offline plan, or finishing what Granite left undone
        if _done(st, tool):
            continue
        if len(trace) >= MAX_STEPS:
            st.notes.append(f"Step limit ({MAX_STEPS}) reached before '{tool}'.")
            break
        if out_of_time():
            st.notes.append(f"Time limit reached before '{tool}'.")
            break
        await step(tool, _plan_args(tool, st), "plan")

    mode = ("granite-tool-calling" if granite_steps and all(s["by"] == "granite" for s in trace)
            else "granite+plan" if granite_steps else "offline-plan")
    return {"area_id": area_id, "mode": mode, "model_id": wx.model_id if st.wx is not None else None,
            "steps": trace, "brief": st.brief, "alerts": st.alerts, "notes": st.notes,
            "scenario_id": st.scenario["scenario_id"] if st.scenario else None, "what_if_storm": st.scenario_is_what_if,
            "top_zones": st.zones or [],
            "duration_s": round(clock() - t0, 1),
            "status": "planning aid from a forecast-driven scenario; not an official warning; alerts are a demo log only"}


def alerts() -> list[dict]:
    return list(ALERTS)


_RUN_LOCK = asyncio.Lock()   # one agent run at a time per process
