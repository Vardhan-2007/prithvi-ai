"""PRITHVI AI API  -  run:  uvicorn main:app --reload   (from backend/)"""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from config import CORS_ORIGINS, VERSION
from api import ai, routes


def create_app() -> FastAPI:
    app = FastAPI(title="PRITHVI AI API", version=VERSION,
                  description="Experimental neighbourhood risk digital-twin API. Outputs are indicative scenario indices, not forecasts.")
    app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_: Request, exc: RequestValidationError):
        # the default answer repeats the input, and NaN or Infinity cannot be written as JSON (it became a 500)
        return JSONResponse(status_code=422, content={"detail": [
            {"loc": [str(x) for x in e.get("loc", ())], "msg": str(e.get("msg", "invalid")), "type": str(e.get("type", ""))} for e in exc.errors()]})

    app.include_router(routes.router)
    app.include_router(ai.router)
    return app


app = create_app()
