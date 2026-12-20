"""AI draft note for ward staff: IBM Granite puts the simulation's facts into plain English.

The model decides nothing. It receives only facts built here from a typed request (numbers and ids, no free
text from the browser), and its answer is shown only if every number in it is among those facts and it does
not talk about evacuation. Names are not checked automatically, so the screen asks the officer to read it."""
from __future__ import annotations

import hashlib
import math
import re
import threading
import time
from collections import deque

from models.schemas import BriefingRequest
from services import granite

STAGES = {"routine": "Routine watch", "ready": "Get ready", "deploy": "Deploy teams", "emergency": "Emergency footing"}
PLACE_RADIUS_M = 150
FOOTER = "Planning aid from a simulation, not an official warning. Follow IMD and the district administration."
SYSTEM = (
    "You draft a short internal note for municipal ward staff from the facts of a flood SIMULATION. "
    "Use only the facts given. Do not add any number, place name, cause or job that is not in the facts. "
    "This is not a forecast and not a public warning: never mention evacuation and never say that flooding will happen. "
    "Write plain English: one sentence on the situation, then up to five short bullet points of jobs, most urgent first. "
    "At most 130 words. No heading and no sign-off."
)
NUMBER = re.compile(r"\d+(?:\.\d+)?")
BANNED = re.compile(r"evacuat", re.IGNORECASE)

# protects the free token allowance if the address is public
MAX_DRAFTS, WINDOW_S = 12, 600
_calls: deque[float] = deque()
_cache: dict[str, dict] = {}
_lock = threading.Lock()


class UnknownId(ValueError):
    pass


class RateLimited(RuntimeError):
    pass


class DraftRejected(RuntimeError):
    pass


def _segment_distance(px: float, py: float, a: list[float], b: list[float]) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = dx * dx + dy * dy
    t = min(1.0, max(0.0, ((px - a[0]) * dx + (py - a[1]) * dy) / length)) if length > 0 else 0.0
    return math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))


def place_name(ds: dict, zone: dict) -> str:
    """The nearest named street, else the nearest named facility, else the zone id (as frontend places.ts)."""
    x, y = zone["cx"], zone["cy"]
    streets = [(_segment_distance(x, y, a, b), r["name"]) for r in ds["roads"] if r.get("name")
               for a, b in zip(r["pts"], r["pts"][1:])]
    if streets and min(streets)[0] <= PLACE_RADIUS_M:
        return min(streets)[1]
    near = [(math.hypot(f["x"] - x, f["y"] - y), f["name"]) for f in ds["facilities"] if (f.get("name") or "").strip()]
    if near and min(near)[0] <= PLACE_RADIUS_M:
        return f"near {min(near)[1]}"
    return zone["id"]


def build_facts(req: BriefingRequest, ds: dict) -> str:
    zones = {z["id"]: z for z in ds["zones"]["zones"]}
    inlets = {i["id"] for i in ds["inlets"]}
    facilities = {f["id"]: f for f in ds["facilities"]}
    lines = [
        f"Readiness level: {STAGES[req.stage]}",
        f"Rain in this simulation: {req.rain_mm:g} mm over {req.duration_h:g} hours",
        f"Drains assumed blocked: {req.blockage_pct} percent (drain points are assumed, not surveyed)",
        f"Places flagged in every case tried: {req.sure}",
        f"Places flagged only in the heavier case: {req.maybe}",
        f"Blocked drains to clear: {req.drains_to_clear}",
        f"Pump jobs: {req.pump_jobs}",
        "Top places, most urgent first:" if req.places else "No place is flagged.",
    ]
    for n, p in enumerate(req.places, 1):
        if p.zone_id not in zones:
            raise UnknownId(f"unknown zone '{p.zone_id}'")
        if any(i not in inlets for i in p.blocked_inlets):
            raise UnknownId("unknown drain id")
        if any(f not in facilities for f in p.facility_ids):
            raise UnknownId("unknown facility id")
        jobs = []
        if p.blocked_inlets:
            jobs.append("check and clear assumed drain points " + ", ".join(p.blocked_inlets))
        if p.pump == "placed":
            jobs.append("run the temporary pump")
        elif p.pump == "consider":
            jobs.append("consider keeping a portable pump nearby")
        names = [facilities[f]["name"] for f in p.facility_ids if (facilities[f].get("name") or "").strip()]
        if names:
            jobs.append("keep access open to " + ", ".join(names))
        jobs.append("send someone to look before and during the rain")
        name = place_name(ds, zones[p.zone_id])
        label = name if name == p.zone_id else f"{name} ({p.zone_id})"
        cases = "flagged in every case" if p.certainty == "sure" else "flagged only in the heavier case"
        lines.append(f"{n}. {label}, {cases}. Jobs: {'; '.join(jobs)}.")
    return "\n".join(lines)


def problems(text: str, facts: str) -> list[str]:
    """Why a draft must not be shown; an empty list means it passed."""
    allowed = {float(n) for n in NUMBER.findall(facts)}
    body = re.sub(r"(?m)^\s*\d{1,2}[.)]\s+", "", text)   # the model's own list numbering
    extra = sorted({n for n in NUMBER.findall(body) if float(n) not in allowed})
    found = [f"these numbers are not in the facts: {', '.join(extra)}"] if extra else []
    if BANNED.search(text):
        found.append("it mentions evacuation")
    return found


def _count_call() -> None:
    now = time.monotonic()
    with _lock:
        while _calls and now - _calls[0] > WINDOW_S:
            _calls.popleft()
        if len(_calls) >= MAX_DRAFTS:
            raise RateLimited("too many AI drafts; wait a few minutes")
        _calls.append(now)


def draft(req: BriefingRequest, ds: dict) -> dict:
    facts = build_facts(req, ds)
    model = granite.setting("WATSONX_MODEL_ID")
    key = hashlib.sha256(f"{model}\n{facts}".encode("utf-8")).hexdigest()
    if key in _cache:
        return _cache[key]
    _count_call()
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": facts}]
    for _ in range(2):
        text = granite.chat(messages)
        found = problems(text, facts)
        if not found:
            if len(_cache) >= 100:
                _cache.clear()
            _cache[key] = {"text": text, "model": model, "footer": FOOTER}
            return _cache[key]
        messages += [{"role": "assistant", "content": text},
                     {"role": "user", "content": f"Rewrite the note. Problem: {'; '.join(found)}. Use only the facts."}]
    raise DraftRejected("; ".join(found))
