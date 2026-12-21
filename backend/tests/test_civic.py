"""Citizen reports + municipal desk: storage, workflow, sign-in, privacy."""
import itertools
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

import config
from civic import auth, db, reports, seed as seedmod
from civic.security import hash_password, verify_password
from main import app

LAT, LON = 16.9515, 82.2395          # inside the pilot area
PW = "correct horse battery staple"
_n = itertools.count()


@pytest.fixture()
def api(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "civic.sqlite3"))
    db.migrate()
    with db.session() as con:
        seedmod.seed(con, PW, reports=0)
    return TestClient(app)


def body(**kw):
    b = {"client_id": f"device-test-{next(_n):08d}", "lat": LAT, "lon": LON, "kind": "water_on_road", "depth_class": "knee", "description": "Water at the junction"}
    b.update(kw)
    return b


def login(api, email="officer@demo.prithvi.invalid", pw=PW):
    r = api.post("/api/v1/auth/login", json={"email": email, "password": pw})
    return r, {"Authorization": "Bearer " + r.json().get("token", "x" * 30)}


def move(api, h, ref, to, **kw):
    return api.post(f"/api/v1/desk/reports/{ref}/move", json={"to": to, **kw}, headers=h)


# ------------------------------------------------------------------ storage
def test_migrations_apply_once(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "x.sqlite3"))
    assert db.migrate() == ["0001_init.sql"]
    assert db.migrate() == []
    with db.session() as con:
        names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"reports", "report_events", "users", "sessions", "organisations", "schema_migrations"} <= names


def test_no_citizen_contact_details_are_stored(api):
    with db.session() as con:
        cols = {r[1] for r in con.execute("PRAGMA table_info(reports)")}
    assert not cols & {"name", "phone", "email", "contact", "ip", "photo"}


# ------------------------------------------------------------------ submitting
def test_submit_gives_a_reference_and_says_it_is_unchecked(api):
    r = api.post("/api/v1/reports", json=body())
    j = r.json()
    assert r.status_code == 201 and j["status"] == "submitted" and j["data_status"] == "citizen_reported"
    assert j["ref"].startswith("KKD-") and len(j["ref"]) == 17 and "not been checked" in j["message"]


def test_retrying_the_same_device_id_gives_the_same_reference(api):
    b = body()
    first = api.post("/api/v1/reports", json=b).json()
    again = api.post("/api/v1/reports", json=b)
    assert again.status_code == 200 and again.json()["ref"] == first["ref"] and again.json()["already_received"] is True
    with db.session() as con:
        assert con.execute("SELECT COUNT(*) FROM reports").fetchone()[0] == 1


@pytest.mark.parametrize("patch,field", [
    ({"kind": "meteor"}, "kind"), ({"client_id": "short"}, "client_id"), ({"client_id": "bad id with spaces!!"}, "client_id"),
    ({"description": "x" * 501}, "description"), ({"lat": 123}, "lat"), ({"observed_at": "yesterday"}, "observed_at")])
def test_bad_input_is_refused_without_echoing_it(api, patch, field):
    r = api.post("/api/v1/reports", json=body(**patch))
    assert r.status_code == 422 and field in str(r.json()["detail"][0]["loc"])
    assert "meteor" not in r.text and "yesterday" not in r.text


def test_outside_the_pilot_area_is_refused(api):
    r = api.post("/api/v1/reports", json=body(lat=17.5, lon=82.9))
    assert r.status_code == 422 and r.json()["error"] == "outside_area"


def test_time_seen_must_be_recent_and_not_in_the_future(api, monkeypatch):
    t = reports.now()
    assert api.post("/api/v1/reports", json=body(observed_at=reports.iso(t - timedelta(days=8)))).json()["error"] == "too_old"
    assert api.post("/api/v1/reports", json=body(observed_at=reports.iso(t + timedelta(hours=2)))).json()["error"] == "future_time"
    assert api.post("/api/v1/reports", json=body(observed_at=reports.iso(t - timedelta(hours=3)))).status_code == 201


def test_hourly_limit_per_sender(api):
    for _ in range(reports.MAX_PER_HOUR):
        assert api.post("/api/v1/reports", json=body()).status_code == 201
    r = api.post("/api/v1/reports", json=body())
    assert r.status_code == 429 and r.json()["error"] == "rate_limited"
    # another sender is not affected
    assert api.post("/api/v1/reports", json=body(), headers={"X-Forwarded-For": "203.0.113.9"}).status_code == 201


def test_control_characters_are_removed_from_text(api):
    ref = api.post("/api/v1/reports", json=body(description="a\x00b\x07c\n<script>")).json()["ref"]
    _, h = login(api)
    d = next(x for x in api.get("/api/v1/desk/reports", headers=h).json()["reports"] if x["ref"] == ref)["description"]
    assert "\x00" not in d and "\x07" not in d


# ------------------------------------------------------------------ citizen views
def test_tracking_shows_progress_but_not_private_notes_or_names(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, h = login(api)
    move(api, h, ref, "verified", note="private: caller was rude", public_note=False)
    move(api, h, ref, "assigned")
    t = api.get(f"/api/v1/reports/{ref}").json()
    assert t["status"] == "assigned" and t["data_status"] == "verified"
    assert [e["status"] for e in t["timeline"]] == ["submitted", "verified", "assigned"]
    assert "rude" not in str(t) and "Demo Officer" not in str(t)


def test_public_note_reaches_the_citizen(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, h = login(api)
    move(api, h, ref, "verified", note="Team will visit by evening.", public_note=True)
    assert "Team will visit" in str(api.get(f"/api/v1/reports/{ref}").json())


def test_unknown_or_odd_references_are_404(api):
    assert api.get("/api/v1/reports/KKD-000000-AAAAAA").status_code == 404
    assert api.get("/api/v1/reports/x'%20OR%201=1--").status_code == 404


def test_community_view_hides_reference_text_and_exact_place(api):
    ref = api.post("/api/v1/reports", json=body(description="my house number 12, call me")).json()["ref"]
    j = api.get("/api/v1/reports/community").json()
    assert ref not in str(j) and "call me" not in str(j)
    r = j["reports"][0]
    assert (r["lat"], r["lon"]) != (LAT, LON) and r["data_status"] == "citizen_reported"
    # a rejected report disappears from the community view
    _, h = login(api)
    move(api, h, ref, "rejected", note="Not a flood")
    assert api.get("/api/v1/reports/community").json()["reports"] == []


# ------------------------------------------------------------------ sign-in
def test_desk_needs_a_session(api):
    assert api.get("/api/v1/desk/reports").status_code == 401
    assert api.get("/api/v1/desk/reports", headers={"Authorization": "Bearer " + "a" * 40}).status_code == 401
    assert api.post("/api/v1/desk/reports/KKD-000000-AAAAAA/move", json={"to": "verified"}).status_code == 401


def test_good_login_names_the_demo_organisation(api):
    r, h = login(api)
    assert r.status_code == 200
    me = api.get("/api/v1/desk/me", headers=h).json()
    assert me["organisation"]["is_demo"] is True and "synthetic" in me["organisation"]["name"]


def test_wrong_password_and_unknown_email_look_the_same(api):
    a = api.post("/api/v1/auth/login", json={"email": "officer@demo.prithvi.invalid", "password": "nope"})
    b = api.post("/api/v1/auth/login", json={"email": "nobody@example.invalid", "password": "nope"})
    assert a.status_code == b.status_code == 401 and a.json() == b.json()


def test_five_wrong_passwords_lock_the_account_even_for_the_right_one(api):
    for _ in range(auth.MAX_FAILS):
        login(api, pw="wrong")
    r, _ = login(api)
    assert r.status_code == 429 and r.json()["error"] == "locked"


def test_lock_expires(api, monkeypatch):
    for _ in range(auth.MAX_FAILS):
        login(api, pw="wrong")
    later = reports.now() + timedelta(minutes=auth.LOCK_MINUTES + 1)
    monkeypatch.setattr(reports, "now", lambda: later)
    assert login(api)[0].status_code == 200


def test_session_expires_and_logout_ends_it(api, monkeypatch):
    _, h = login(api)
    assert api.get("/api/v1/desk/me", headers=h).status_code == 200
    api.post("/api/v1/auth/logout", headers=h)
    assert api.get("/api/v1/desk/me", headers=h).status_code == 401
    _, h2 = login(api)
    later = reports.now() + timedelta(hours=auth.SESSION_HOURS + 1)
    monkeypatch.setattr(reports, "now", lambda: later)
    assert api.get("/api/v1/desk/me", headers=h2).status_code == 401


def test_passwords_and_tokens_are_not_stored_in_clear(api):
    r, h = login(api)
    token = r.json()["token"]
    with db.session() as con:
        hashes = [x[0] for x in con.execute("SELECT password_hash FROM users")]
        stored = [x[0] for x in con.execute("SELECT token_hash FROM sessions")]
    assert all(PW not in x and x.startswith("scrypt$") for x in hashes)
    assert token not in stored and verify_password(PW, hashes[0]) and not verify_password("x", hashes[0])
    assert hash_password("a") != hash_password("a")      # salted


# ------------------------------------------------------------------ workflow
def test_full_path_from_report_to_closed(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, off = login(api)
    _, sup = login(api, "supervisor@demo.prithvi.invalid")
    for to in ("verified", "assigned", "in_progress", "resolved"):
        assert move(api, off, ref, to).status_code == 200, to
    assert move(api, off, ref, "closed").status_code == 403       # only a supervisor closes
    assert move(api, sup, ref, "closed").status_code == 200
    assert api.get(f"/api/v1/reports/{ref}").json()["status"] == "closed"
    assert move(api, sup, ref, "verified").status_code == 409     # closed is final


def test_steps_cannot_be_skipped(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, h = login(api)
    r = move(api, h, ref, "resolved")
    assert r.status_code == 409 and r.json()["error"] == "bad_transition"
    assert move(api, h, ref, "assigned").status_code == 409       # must be verified first


def test_rejecting_needs_a_reason_and_duplicates_need_an_original(api):
    a = api.post("/api/v1/reports", json=body()).json()["ref"]
    b = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, h = login(api)
    assert move(api, h, a, "rejected").status_code == 422
    assert move(api, h, a, "duplicate").status_code == 422
    assert move(api, h, a, "duplicate", duplicate_of="KKD-000000-AAAAAA").status_code == 422
    assert move(api, h, a, "duplicate", duplicate_of=a).status_code == 422       # not itself
    assert move(api, h, a, "duplicate", duplicate_of=b).status_code == 200


def test_only_a_supervisor_assigns_to_someone_else(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, off = login(api); _, sup = login(api, "supervisor@demo.prithvi.invalid")
    move(api, off, ref, "verified")
    officers = api.get("/api/v1/desk/reports", headers=off).json()["officers"]
    sup_id = next(o["id"] for o in officers if o["role"] == "supervisor")
    assert move(api, off, ref, "assigned", assign_to=sup_id).status_code == 403
    assert move(api, sup, ref, "assigned", assign_to=sup_id).status_code == 200
    assert move(api, sup, ref, "assigned", assign_to=9999).status_code == 409    # already assigned: wrong step, not a crash


def test_every_change_is_recorded_with_who_and_when(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, h = login(api)
    move(api, h, ref, "verified", note="ok")
    with db.session() as con:
        ev = con.execute("SELECT * FROM report_events ORDER BY id").fetchall()
    assert [(e["from_status"], e["to_status"]) for e in ev] == [(None, "submitted"), ("submitted", "verified")]
    assert ev[0]["actor_user_id"] is None and ev[1]["actor_user_id"] is not None and ev[1]["at"]


# ------------------------------------------------------------------ priority
def test_priority_is_a_readable_points_list(api):
    api.post("/api/v1/reports", json=body(kind="water_in_building", depth_class="waist"))
    api.post("/api/v1/reports", json=body(kind="other", depth_class="unknown"), headers={"X-Forwarded-For": "198.51.100.2"})
    _, h = login(api)
    rows = api.get("/api/v1/desk/reports", headers=h).json()["reports"]
    assert rows[0]["kind"] == "water_in_building" and rows[0]["priority"]["score"] > rows[1]["priority"]["score"]
    p = rows[0]["priority"]
    assert p["score"] == sum(f["points"] for f in p["factors"])
    assert {f["basis"] for f in p["factors"]} >= {"citizen-reported", "simulated"}


def test_closed_reports_sort_after_open_ones(api):
    a = api.post("/api/v1/reports", json=body(depth_class="waist", kind="water_in_building")).json()["ref"]
    api.post("/api/v1/reports", json=body(depth_class="ankle"), headers={"X-Forwarded-For": "198.51.100.3"})
    _, h = login(api)
    move(api, h, a, "rejected", note="duplicate call")
    assert api.get("/api/v1/desk/reports", headers=h).json()["reports"][-1]["ref"] == a


# ------------------------------------------------------------------ seed
def test_seed_is_idempotent_and_marks_demo_data(api):
    with db.session() as con:
        seedmod.seed(con, PW, reports=6)
        seedmod.seed(con, PW, reports=6)
        assert con.execute("SELECT COUNT(*) FROM reports").fetchone()[0] == 6
        assert con.execute("SELECT COUNT(*) FROM reports WHERE is_synthetic = 1").fetchone()[0] == 6
        assert con.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 2
    _, h = login(api)
    assert all(r["is_synthetic"] for r in api.get("/api/v1/desk/reports", headers=h).json()["reports"])


def test_no_password_or_secret_is_committed():
    import pathlib
    src = pathlib.Path(seedmod.__file__).read_text(encoding="utf-8")
    assert "password=" not in src.replace("password=None", "") .replace("password: str | None", "")


def test_startup_migrates_and_seeds_only_when_asked(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "boot.sqlite3"))
    monkeypatch.setattr(config, "SEED_DEMO", False)
    with TestClient(app) as c:
        assert c.get("/api/v1/reports/community").json()["reports"] == []
    with db.session() as con:
        assert con.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
    monkeypatch.setattr(config, "SEED_DEMO", True)
    monkeypatch.setenv("PRITHVI_DEMO_PASSWORD", PW)
    with TestClient(app) as c:
        assert login(c)[0].status_code == 200


def test_officer_detail_shows_private_notes_and_names_but_citizen_tracking_does_not(api):
    ref = api.post("/api/v1/reports", json=body()).json()["ref"]
    _, h = login(api)
    move(api, h, ref, "verified", note="private: confirmed by phone", public_note=False)
    d = api.get(f"/api/v1/desk/reports/{ref}", headers=h).json()
    assert [e["to"] for e in d["events"]] == ["submitted", "verified"]
    assert d["events"][1]["note"] == "private: confirmed by phone" and d["events"][1]["actor"].startswith("Demo Officer")
    assert d["priority"]["factors"]
    assert "confirmed by phone" not in str(api.get(f"/api/v1/reports/{ref}").json())
    assert api.get(f"/api/v1/desk/reports/{ref}").status_code == 401           # needs a session
    assert api.get("/api/v1/desk/reports/KKD-000000-AAAAAA", headers=h).status_code == 404
