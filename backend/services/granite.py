"""IBM watsonx.ai (Granite) text chat, using only the standard library.

Off unless WATSONX_API_KEY and WATSONX_PROJECT_ID are set, in the environment or in the .env file at the
repository root (git-ignored). The key is sent only to IBM's sign-in address; it is never returned or logged.
Setup: docs/ai-setup.md."""
from __future__ import annotations

import json
import logging
import os
import time
import urllib.error
import urllib.parse
import urllib.request

from config import REPO

log = logging.getLogger("prithvi.granite")

ENV_FILE = REPO / ".env"
DEFAULTS = {
    "WATSONX_URL": "https://us-south.ml.cloud.ibm.com",
    "WATSONX_MODEL_ID": "ibm/granite-4-h-small",
    "WATSONX_VERSION": "2024-10-08",
    "WATSONX_IAM_URL": "https://iam.cloud.ibm.com/identity/token",
}
HINTS = {400: "check the key, project ID and model ID", 401: "check WATSONX_API_KEY",
         403: "the key has no access to this project", 404: "check the region URL, project ID and model ID",
         429: "the free allowance or rate limit is used up"}

_token: dict = {"key": "", "value": "", "until": 0.0}


class GraniteUnavailable(RuntimeError):
    pass


def setting(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value and ENV_FILE.is_file():
        for line in ENV_FILE.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            key, sep, rest = line.partition("=")
            if sep and key.strip() == name:
                value = rest.strip().strip("\"'")
    return value or DEFAULTS.get(name, "")


def configured() -> bool:
    return bool(setting("WATSONX_API_KEY") and setting("WATSONX_PROJECT_ID"))


def _post(url: str, data: bytes, headers: dict[str, str], timeout: float) -> dict:
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        log.warning("IBM %s for %s: %s", exc.code, url.split("?")[0], exc.read()[:400])
        hint = HINTS.get(exc.code)
        raise GraniteUnavailable(f"IBM answered with HTTP {exc.code}" + (f" ({hint})" if hint else "")) from exc
    except (urllib.error.URLError, OSError, ValueError) as exc:
        raise GraniteUnavailable("could not reach IBM watsonx.ai") from exc


def _bearer() -> str:
    """A short-lived sign-in token made from the API key, reused until five minutes before it expires."""
    key = setting("WATSONX_API_KEY")
    if _token["key"] == key and time.time() < _token["until"]:
        return _token["value"]
    body = urllib.parse.urlencode({"grant_type": "urn:ibm:params:oauth:grant-type:apikey", "apikey": key}).encode()
    out = _post(setting("WATSONX_IAM_URL"), body,
                {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"}, 15)
    value = out.get("access_token")
    if not value:
        raise GraniteUnavailable("IBM sign-in returned no token")
    _token.update(key=key, value=value, until=time.time() + max(60.0, float(out.get("expires_in") or 3600) - 300))
    return value


def chat(messages: list[dict[str, str]], max_tokens: int = 400) -> str:
    if not configured():
        raise GraniteUnavailable("not set up")
    url = f"{setting('WATSONX_URL').rstrip('/')}/ml/v1/text/chat?version={setting('WATSONX_VERSION')}"
    body = {"model_id": setting("WATSONX_MODEL_ID"), "project_id": setting("WATSONX_PROJECT_ID"),
            "messages": messages, "max_tokens": max_tokens, "temperature": 0.2, "time_limit": 30000}
    out = _post(url, json.dumps(body).encode("utf-8"),
                {"Authorization": f"Bearer {_bearer()}", "Content-Type": "application/json", "Accept": "application/json"}, 40)
    try:
        choice = out["choices"][0]
        text = choice["message"]["content"].strip()
    except (KeyError, IndexError, TypeError, AttributeError) as exc:
        raise GraniteUnavailable("IBM sent an answer in an unexpected shape") from exc
    if not text or choice.get("finish_reason") == "length":
        raise GraniteUnavailable("IBM sent an empty or cut-off answer")
    return text
