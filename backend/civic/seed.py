"""Demo organisation and made-up demo reports. Nothing here is real: the organisation is a labelled stand-in and the
reports are generated. No password is stored in the repository; pass one in (PRITHVI_DEMO_PASSWORD) or one is made and printed once.

    python -m civic.seed            (from backend/)
"""
from __future__ import annotations

import os
import random
import secrets
import sqlite3

from civic import db
from civic.reports import create_report, transition, zone_centre
from civic.security import hash_password
from civic.reports import iso, now

ORG_ID = "demo-office"
USERS = [("officer@demo.prithvi.invalid", "Demo Officer (synthetic)", "officer"),
         ("supervisor@demo.prithvi.invalid", "Demo Supervisor (synthetic)", "supervisor")]


def seed(con: sqlite3.Connection, password: str | None = None, reports: int = 14) -> dict:
    """Idempotent. Returns the password used when the users were created, else None."""
    from services.data import dataset
    used = None
    con.execute("INSERT OR IGNORE INTO organisations VALUES (?,?,1)", (ORG_ID, "Demo municipal office (synthetic, not a real organisation)"))
    if not con.execute("SELECT 1 FROM users WHERE org_id = ?", (ORG_ID,)).fetchone():
        used = password or secrets.token_urlsafe(12)
        for email, name, role in USERS:
            con.execute("INSERT INTO users (org_id, email, name, role, password_hash, created_at) VALUES (?,?,?,?,?,?)",
                        (ORG_ID, email, name, role, hash_password(used), iso(now())))
    rng = random.Random(20261221)
    zones = [z["id"] for z in dataset()["zones"]["zones"] if z["n_buildings"] > 0]
    kinds = ["water_on_road", "water_in_building", "blocked_drain", "other"]
    officer = con.execute("SELECT * FROM users WHERE role = 'officer' AND org_id = ?", (ORG_ID,)).fetchone()
    for i in range(reports):
        cid = f"demo-seed-report-{i:04d}"
        if con.execute("SELECT 1 FROM reports WHERE client_id = ?", (cid,)).fetchone():
            continue
        lat, lon = zone_centre(rng.choice(zones))
        rec, _ = create_report(con, {"client_id": cid, "lat": lat, "lon": lon, "kind": rng.choice(kinds),
                                     "depth_class": rng.choice(["unknown", "ankle", "knee", "waist"]),
                                     "description": "Demo report (made up).", "lang": "en"}, f"seed-{i}", synthetic=True, skip_limit=True)
        if officer and i % 3 == 0:
            transition(con, officer, rec["ref"], "verified", note="Checked on the demo desk.", public_note=True)
        if officer and i % 6 == 0:
            transition(con, officer, rec["ref"], "assigned")
    return {"password": used}


if __name__ == "__main__":
    db.migrate()
    with db.session() as con:
        out = seed(con, os.environ.get("PRITHVI_DEMO_PASSWORD"))
    print("Demo users: " + ", ".join(e for e, _, _ in USERS))
    print("Password:", out["password"] if out["password"] else "(unchanged, users already existed)")
