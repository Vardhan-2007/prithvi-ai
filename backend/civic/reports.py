"""Citizen waterlogging reports and the municipal workflow around them.

Honesty rules kept here:
 * a report is "citizen-reported" until an officer verifies it; it never changes the simulation;
 * the priority score is a plain points list an officer can read, not a prediction;
 * the public views never expose the reference number, the free text, or an officer's name.
"""
from __future__ import annotations

import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

import config
from civic.security import source_key
from services import scenarios
from services.data import dataset

KINDS = ("water_on_road", "water_in_building", "blocked_drain", "other")
DEPTHS = ("unknown", "ankle", "knee", "waist")
STATUSES = ("submitted", "verified", "rejected", "duplicate", "assigned", "in_progress", "resolved", "closed")
OPEN = ("submitted", "verified", "assigned", "in_progress")
# who may move a report from one status to another
TRANSITIONS: dict[str, dict[str, str]] = {      # from -> {to: lowest role allowed}
    "submitted": {"verified": "officer", "rejected": "officer", "duplicate": "officer"},
    "verified": {"assigned": "officer", "rejected": "officer", "duplicate": "officer"},
    "assigned": {"in_progress": "officer", "verified": "officer"},
    "in_progress": {"resolved": "officer"},
    "resolved": {"closed": "supervisor", "in_progress": "supervisor"},
    "rejected": {}, "duplicate": {}, "closed": {},
}
MAX_PER_HOUR = 10
MAX_DESC = 500
_REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"    # no 0/O/1/I


class CivicError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def now() -> datetime:                                # a function so tests can move the clock
    return datetime.now(timezone.utc)


def iso(d: datetime) -> str:
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


# ---------------------------------------------------------------- place
def zone_of(lat: float, lon: float) -> str | None:
    """Id of the 100 m analysis zone holding this point, or None when it lies outside the pilot area."""
    ds = dataset(); m = ds["meta"]
    x = (lon - m["origin"]["lon"]) * m["m_per_deg"]["lon"]; y = (lat - m["origin"]["lat"]) * m["m_per_deg"]["lat"]
    W, H = m["size_m"]
    if not (0 <= x < W and 0 <= y < H):
        return None
    zs, nx = ds["zones"]["size_m"], ds["zones"]["nx"]
    return f"zone_{int(y // zs) * nx + int(x // zs):03d}"


def zone_centre(zone_id: str) -> list[float]:
    ds = dataset(); m = ds["meta"]
    z = next(z for z in ds["zones"]["zones"] if z["id"] == zone_id)
    return [round(m["origin"]["lat"] + z["cy"] / m["m_per_deg"]["lat"], 6), round(m["origin"]["lon"] + z["cx"] / m["m_per_deg"]["lon"], 6)]


# ---------------------------------------------------------------- creating
def _clean(text: str) -> str:
    text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", " ", text or "")
    return re.sub(r"[ \t]+", " ", text).strip()[:MAX_DESC]


def _new_ref(con: sqlite3.Connection) -> str:
    for _ in range(20):
        ref = "KKD-%s-%s" % (now().strftime("%y%m%d"), "".join(secrets.choice(_REF_ALPHABET) for _ in range(6)))
        if not con.execute("SELECT 1 FROM reports WHERE ref = ?", (ref,)).fetchone():
            return ref
    raise CivicError(503, "ref_unavailable", "could not make a reference number, try again")


def _event(con, report_id: int, to_status: str, *, frm: str | None = None, actor: int | None = None, note: str = "", public: bool = False) -> None:
    con.execute("INSERT INTO report_events (report_id, at, actor_user_id, from_status, to_status, note, public) VALUES (?,?,?,?,?,?,?)",
                (report_id, iso(now()), actor, frm, to_status, _clean(note), 1 if public else 0))


def create_report(con: sqlite3.Connection, body: dict, who: str, *, synthetic: bool = False, skip_limit: bool = False) -> tuple[dict, bool]:
    """Returns (summary, already_existed). Retrying the same client_id returns the same reference number."""
    client_id = body["client_id"]
    old = con.execute("SELECT * FROM reports WHERE client_id = ?", (client_id,)).fetchone()
    if old:
        return _receipt(old), True
    zone = zone_of(body["lat"], body["lon"])
    if zone is None:
        raise CivicError(422, "outside_area", "This place is outside the pilot area (central Kakinada). Reports can only be taken for the pilot area.")
    t = now()
    observed = parse_iso(body["observed_at"]) if body.get("observed_at") else t
    if observed > t + timedelta(minutes=5):
        raise CivicError(422, "future_time", "The time seen is in the future.")
    if observed < t - timedelta(days=7):
        raise CivicError(422, "too_old", "Reports older than 7 days are not taken.")
    key = source_key(config.RATE_SALT, who)
    if not skip_limit:
        n = con.execute("SELECT COUNT(*) FROM reports WHERE source_key = ? AND created_at > ?", (key, iso(t - timedelta(hours=1)))).fetchone()[0]
        if n >= MAX_PER_HOUR:
            raise CivicError(429, "rate_limited", "Too many reports from this device in the last hour. Please try again later.")
    ref = _new_ref(con)
    cur = con.execute(
        "INSERT INTO reports (ref, client_id, area_id, zone_id, lat, lon, kind, depth_class, description, lang, observed_at, created_at, is_synthetic, source_key)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (ref, client_id, config.AREA_ID, zone, round(body["lat"], 6), round(body["lon"], 6), body["kind"], body["depth_class"],
         _clean(body.get("description", "")), body.get("lang", "en"), iso(observed), iso(t), 1 if synthetic else 0, key))
    _event(con, cur.lastrowid, "submitted", note="Report received.", public=True)
    return _receipt(con.execute("SELECT * FROM reports WHERE id = ?", (cur.lastrowid,)).fetchone()), False


def _receipt(r: sqlite3.Row) -> dict:
    return {"ref": r["ref"], "status": r["status"], "created_at": r["created_at"], "zone_id": r["zone_id"],
            "data_status": "citizen_reported", "is_synthetic": bool(r["is_synthetic"])}


# ---------------------------------------------------------------- citizen views
def _label(status: str) -> str:
    return "citizen_reported" if status == "submitted" else "verified"


def track(con: sqlite3.Connection, ref: str) -> dict:
    r = con.execute("SELECT * FROM reports WHERE ref = ?", (ref.strip().upper(),)).fetchone()
    if not r:
        raise CivicError(404, "unknown_ref", "No report with this reference number.")
    ev = con.execute("SELECT at, to_status, note, public FROM report_events WHERE report_id = ? ORDER BY id", (r["id"],)).fetchall()
    return {"ref": r["ref"], "status": r["status"], "data_status": _label(r["status"]), "kind": r["kind"], "depth_class": r["depth_class"],
            "zone_id": r["zone_id"], "created_at": r["created_at"], "is_synthetic": bool(r["is_synthetic"]),
            "timeline": [{"at": e["at"], "status": e["to_status"], "note": e["note"] if e["public"] else ""} for e in ev]}


def community(con: sqlite3.Connection, hours: int = 48) -> list[dict]:
    """What a neighbour may see: place (zone centre only), kind, depth, status. No reference number, no free text."""
    since = iso(now() - timedelta(hours=hours))
    rows = con.execute("SELECT * FROM reports WHERE created_at > ? AND status NOT IN ('rejected', 'duplicate') ORDER BY created_at DESC LIMIT 200", (since,)).fetchall()
    out = []
    for r in rows:
        lat, lon = zone_centre(r["zone_id"])
        out.append({"zone_id": r["zone_id"], "lat": lat, "lon": lon, "kind": r["kind"], "depth_class": r["depth_class"], "status": r["status"],
                    "data_status": _label(r["status"]), "created_at": r["created_at"], "is_synthetic": bool(r["is_synthetic"])})
    return out


# ---------------------------------------------------------------- officer views
_DEPTH_PTS = {"waist": 3, "knee": 2, "ankle": 1, "unknown": 0}
_KIND_PTS = {"water_in_building": 2, "water_on_road": 1, "blocked_drain": 1, "other": 0}


def priority(r: sqlite3.Row, zone_index: float, zone_band: str, corroborating: int, facilities: int) -> dict:
    """A points list, highest first to act on. Every line is shown to the officer; none of it is a forecast."""
    f = [("Water depth reported (" + r["depth_class"] + ")", _DEPTH_PTS[r["depth_class"]], "citizen-reported"),
         ("Kind of problem (" + r["kind"].replace("_", " ") + ")", _KIND_PTS[r["kind"]], "citizen-reported")]
    f.append((f"Model risk index of this 100 m zone: {zone_index:.0f} ({zone_band})", 2 if zone_band == "highest" else 1 if zone_band == "higher" else 0, "simulated"))
    f.append((f"Other reports of the same kind in this zone in 3 h: {corroborating}", min(corroborating, 3), "citizen-reported"))
    f.append((f"Hospital, shelter or emergency facility in the zone: {facilities}", 2 if facilities else 0, "mapped"))
    return {"score": sum(p for _, p, _ in f), "factors": [{"label": a, "points": p, "basis": b} for a, p, b in f]}


def officer_list(con: sqlite3.Connection, status: str | None = None) -> list[dict]:
    ds = dataset(); zmap = {z["id"]: z for z in ds["zones"]["zones"]}
    base = scenarios.baseline("provisional")["zones"]; bidx = {z["id"]: z for z in zip_ids(ds, base)}
    q = "SELECT r.*, u.name AS assignee FROM reports r LEFT JOIN users u ON u.id = r.assigned_to"
    args: tuple = ()
    if status:
        if status not in STATUSES:
            raise CivicError(422, "bad_status", "unknown status")
        q += " WHERE r.status = ?"; args = (status,)
    rows = con.execute(q, args).fetchall()
    out = []
    for r in rows:
        z = zmap[r["zone_id"]]; b = bidx[r["zone_id"]]
        since = iso(parse_iso(r["created_at"]) - timedelta(hours=3))
        corr = con.execute("SELECT COUNT(*) FROM reports WHERE zone_id = ? AND kind = ? AND id != ? AND created_at >= ? AND status NOT IN ('rejected','duplicate')",
                           (r["zone_id"], r["kind"], r["id"], since)).fetchone()[0]
        fac = sum(z["facilities"].values())
        p = priority(r, b["risk_index"], b["band"], corr, fac)
        out.append({"ref": r["ref"], "status": r["status"], "kind": r["kind"], "depth_class": r["depth_class"], "description": r["description"], "lang": r["lang"],
                    "lat": r["lat"], "lon": r["lon"], "zone_id": r["zone_id"], "observed_at": r["observed_at"], "created_at": r["created_at"],
                    "assigned_to": r["assignee"], "duplicate_of": r["duplicate_of"], "is_synthetic": bool(r["is_synthetic"]),
                    "data_status": _label(r["status"]), "priority": p})
    out.sort(key=lambda x: (x["status"] not in OPEN, -x["priority"]["score"], x["created_at"]))
    return out


def zip_ids(ds: dict, base: list[dict]):
    for z, b in zip(ds["zones"]["zones"], base):
        yield {"id": z["id"], "risk_index": b["risk_index"], "band": b["band"]}


def officer_detail(con: sqlite3.Connection, ref: str) -> dict:
    """The full history an officer sees: private notes and who did each step. Never sent to citizens."""
    for r in officer_list(con):
        if r["ref"] == ref.strip().upper():
            break
    else:
        raise CivicError(404, "unknown_ref", "No report with this reference number.")
    ev = con.execute("SELECT e.at, e.from_status, e.to_status, e.note, e.public, u.name AS actor FROM report_events e JOIN reports p ON p.id = e.report_id "
                     "LEFT JOIN users u ON u.id = e.actor_user_id WHERE p.ref = ? ORDER BY e.id", (r["ref"],)).fetchall()
    return {**r, "events": [{"at": e["at"], "from": e["from_status"], "to": e["to_status"], "note": e["note"], "public": bool(e["public"]),
                             "actor": e["actor"] or "Citizen / system"} for e in ev]}


def transition(con: sqlite3.Connection, user: sqlite3.Row, ref: str, to: str, *, note: str = "", public_note: bool = False,
               assign_to: int | None = None, duplicate_of: str | None = None) -> dict:
    r = con.execute("SELECT * FROM reports WHERE ref = ?", (ref.strip().upper(),)).fetchone()
    if not r:
        raise CivicError(404, "unknown_ref", "No report with this reference number.")
    allowed = TRANSITIONS.get(r["status"], {})
    if to not in allowed:
        raise CivicError(409, "bad_transition", f"A report that is '{r['status']}' cannot be changed to '{to}'.")
    if allowed[to] == "supervisor" and user["role"] != "supervisor":
        raise CivicError(403, "forbidden", "Only a supervisor can do this.")
    note = _clean(note)
    if to == "rejected" and not note:
        raise CivicError(422, "note_required", "Say why the report is rejected.")
    sets, args = ["status = ?"], [to]
    if to == "assigned":
        target = assign_to if assign_to is not None else user["id"]
        if target != user["id"] and user["role"] != "supervisor":
            raise CivicError(403, "forbidden", "Only a supervisor can assign a report to someone else.")
        if not con.execute("SELECT 1 FROM users WHERE id = ?", (target,)).fetchone():
            raise CivicError(422, "bad_assignee", "unknown officer")
        sets.append("assigned_to = ?"); args.append(target)
    if to == "verified" and r["status"] == "assigned":
        sets.append("assigned_to = NULL")
    if to == "duplicate":
        orig = con.execute("SELECT ref FROM reports WHERE ref = ? AND id != ?", ((duplicate_of or "").strip().upper(), r["id"])).fetchone()
        if not orig:
            raise CivicError(422, "bad_duplicate", "Give the reference number of the report this repeats.")
        sets.append("duplicate_of = ?"); args.append(orig["ref"])
    con.execute(f"UPDATE reports SET {', '.join(sets)} WHERE id = ?", (*args, r["id"]))
    _event(con, r["id"], to, frm=r["status"], actor=user["id"], note=note, public=public_note)
    return track(con, r["ref"])
