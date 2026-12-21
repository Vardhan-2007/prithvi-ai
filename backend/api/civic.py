"""Citizen reports and the municipal desk. Public endpoints need no sign-in; /api/v1/desk/* needs a session token."""
from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from civic import auth, db, reports
from civic.reports import CivicError

router = APIRouter()
_TIME = r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z"


class ReportIn(BaseModel):
    client_id: str = Field(min_length=16, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    kind: Literal["water_on_road", "water_in_building", "blocked_drain", "other"]
    depth_class: Literal["unknown", "ankle", "knee", "waist"] = "unknown"
    description: str = Field(default="", max_length=reports.MAX_DESC)
    lang: Literal["en", "te"] = "en"
    observed_at: str | None = Field(default=None, pattern=_TIME)


class LoginIn(BaseModel):
    email: str = Field(max_length=120)
    password: str = Field(max_length=200)


class MoveIn(BaseModel):
    to: Literal["verified", "rejected", "duplicate", "assigned", "in_progress", "resolved", "closed"]
    note: str = Field(default="", max_length=reports.MAX_DESC)
    public_note: bool = False
    assign_to: int | None = None
    duplicate_of: str | None = Field(default=None, max_length=32)


def _who(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return (fwd.split(",")[0].strip() if fwd else "") or (request.client.host if request.client else "unknown")


def _token(authorization: str | None) -> str | None:
    m = re.fullmatch(r"Bearer ([A-Za-z0-9_-]{20,100})", authorization or "")
    return m.group(1) if m else None


def _fail(e: CivicError):
    return JSONResponse(status_code=e.status, content={"error": e.code, "message": e.message})


# ------------------------------------------------------------- public
@router.post("/api/v1/reports")
def submit(body: ReportIn, request: Request):
    try:
        with db.session() as con:
            rec, again = reports.create_report(con, body.model_dump(), _who(request))
    except CivicError as e:
        return _fail(e)
    return JSONResponse(status_code=200 if again else 201, content={**rec, "already_received": again,
        "message": "Report received. Keep this reference number to follow its progress. It is a citizen report: it has not been checked yet."})


@router.get("/api/v1/reports/community")
def community():
    with db.session() as con:
        return {"data_status": "citizen_reported", "note": "Reports from residents. Only reports an officer has verified are marked verified.", "reports": reports.community(con)}


@router.get("/api/v1/reports/{ref}")
def track(ref: str):
    if not re.fullmatch(r"[A-Za-z0-9-]{8,32}", ref):
        raise HTTPException(404, "unknown reference")
    try:
        with db.session() as con:
            return reports.track(con, ref)
    except CivicError as e:
        return _fail(e)


# ------------------------------------------------------------- municipal desk
@router.post("/api/v1/auth/login")
def login(body: LoginIn):
    try:
        with db.session() as con:
            return auth.login(con, body.email, body.password)
    except CivicError as e:
        return _fail(e)


@router.post("/api/v1/auth/logout")
def logout(authorization: str | None = Header(default=None)):
    with db.session() as con:
        auth.logout(con, _token(authorization))
    return {"ok": True}


@router.get("/api/v1/desk/me")
def me(authorization: str | None = Header(default=None)):
    try:
        with db.session() as con:
            return auth.public_user(con, auth.user_for(con, _token(authorization)))
    except CivicError as e:
        return _fail(e)


@router.get("/api/v1/desk/reports")
def desk_reports(status: str | None = None, authorization: str | None = Header(default=None)):
    try:
        with db.session() as con:
            auth.user_for(con, _token(authorization))
            return {"note": "Priority is a points list from the report and the model's assumed risk. It is not a forecast.",
                    "reports": reports.officer_list(con, status), "officers": auth.list_officers(con)}
    except CivicError as e:
        return _fail(e)


@router.get("/api/v1/desk/reports/{ref}")
def desk_detail(ref: str, authorization: str | None = Header(default=None)):
    if not re.fullmatch(r"[A-Za-z0-9-]{8,32}", ref):
        raise HTTPException(404, "unknown reference")
    try:
        with db.session() as con:
            auth.user_for(con, _token(authorization))
            return reports.officer_detail(con, ref)
    except CivicError as e:
        return _fail(e)


@router.post("/api/v1/desk/reports/{ref}/move")
def desk_move(ref: str, body: MoveIn, authorization: str | None = Header(default=None)):
    try:
        with db.session() as con:
            user = auth.user_for(con, _token(authorization))
            return reports.transition(con, user, ref, body.to, note=body.note, public_note=body.public_note,
                                      assign_to=body.assign_to, duplicate_of=body.duplicate_of)
    except CivicError as e:
        return _fail(e)
