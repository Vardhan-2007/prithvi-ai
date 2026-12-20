"""The only generative-AI part of the product: an optional draft note written by IBM Granite (services/briefing.py)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool

from models.schemas import BriefingRequest
from services import briefing, granite
from services.data import dataset

router = APIRouter()


@router.get("/api/v1/ai/status")
def ai_status():
    on = granite.configured()
    return {"configured": on, "model": granite.setting("WATSONX_MODEL_ID") if on else None}


@router.post("/api/v1/ai/briefing")
async def ai_briefing(req: BriefingRequest):
    if not granite.configured():
        raise HTTPException(503, "AI drafting is not set up on this server (docs/ai-setup.md)")
    try:
        return await run_in_threadpool(briefing.draft, req, dataset())
    except briefing.UnknownId as exc:
        raise HTTPException(422, str(exc)) from exc
    except briefing.RateLimited as exc:
        raise HTTPException(429, str(exc), headers={"Retry-After": "120"}) from exc
    except briefing.DraftRejected as exc:
        raise HTTPException(502, f"the AI text failed the fact check: {exc}") from exc
    except granite.GraniteUnavailable as exc:
        raise HTTPException(502, f"AI drafting failed: {exc}") from exc
