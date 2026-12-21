"""Municipal sign-in: password check, lock-out after repeated failures, expiring server-side sessions."""
from __future__ import annotations

import sqlite3
from datetime import timedelta

from civic import reports
from civic.reports import CivicError, iso, parse_iso
from civic.security import hash_password, new_token, token_hash, verify_password

SESSION_HOURS = 8
MAX_FAILS = 5
LOCK_MINUTES = 15
# a hash to check against when the email is unknown, so timing does not reveal which emails exist
_DUMMY = hash_password("not-a-real-password")


def login(con: sqlite3.Connection, email: str, password: str) -> dict:
    email = email.strip().lower()
    since = iso(reports.now() - timedelta(minutes=LOCK_MINUTES))
    fails = con.execute("SELECT COUNT(*) FROM login_attempts WHERE email = ? AND ok = 0 AND at > ?", (email, since)).fetchone()[0]
    if fails >= MAX_FAILS:
        raise CivicError(429, "locked", f"Too many wrong passwords. Try again in {LOCK_MINUTES} minutes.")
    u = con.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    ok = verify_password(password, u["password_hash"] if u else _DUMMY) and u is not None
    con.execute("INSERT INTO login_attempts (email, at, ok) VALUES (?,?,?)", (email, iso(reports.now()), 1 if ok else 0))
    if not ok:
        con.commit()    # the failed attempt must survive the error below
        raise CivicError(401, "bad_login", "Wrong email or password.")
    token = new_token()
    t = reports.now()
    con.execute("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)",
                (token_hash(token), u["id"], iso(t), iso(t + timedelta(hours=SESSION_HOURS))))
    return {"token": token, "expires_at": iso(t + timedelta(hours=SESSION_HOURS)), "user": public_user(con, u)}


def public_user(con: sqlite3.Connection, u: sqlite3.Row) -> dict:
    org = con.execute("SELECT * FROM organisations WHERE id = ?", (u["org_id"],)).fetchone()
    return {"id": u["id"], "name": u["name"], "role": u["role"], "email": u["email"],
            "organisation": {"id": org["id"], "name": org["name"], "is_demo": bool(org["is_demo"])}}


def user_for(con: sqlite3.Connection, token: str | None) -> sqlite3.Row:
    if not token:
        raise CivicError(401, "no_session", "Sign in first.")
    row = con.execute("SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?", (token_hash(token),)).fetchone()
    if not row or parse_iso(row["expires_at"]) <= reports.now():
        raise CivicError(401, "no_session", "Your session has ended. Sign in again.")
    return row


def logout(con: sqlite3.Connection, token: str | None) -> None:
    if token:
        con.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))


def list_officers(con: sqlite3.Connection) -> list[dict]:
    return [{"id": r["id"], "name": r["name"], "role": r["role"]} for r in con.execute("SELECT id, name, role FROM users ORDER BY id")]
