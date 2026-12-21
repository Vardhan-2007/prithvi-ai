"""IBM watsonx.ai client: IAM token (cached) + text chat with optional tool calling. Stdlib only.

Configuration comes from backend env vars only (never the repo or the frontend):
    WATSONX_APIKEY        IBM Cloud API key
    WATSONX_PROJECT_ID    watsonx.ai project id  (or WATSONX_SPACE_ID for a deployment space)
    WATSONX_URL           regional endpoint, default https://us-south.ml.cloud.ibm.com
    WATSONX_MODEL_ID      chat model, default ibm/granite-4-h-small
    WATSONX_API_VERSION   API version date, default 2024-03-14

With no key (or no project/space) the app runs exactly as before on its local engines: callers check
`configured()` and catch `WatsonxUnavailable` to fall back.

API references (checked 2026-12):
  IAM   https://cloud.ibm.com/apidocs/iam-identity-token-api#gettoken-apikey
        POST https://iam.cloud.ibm.com/identity/token  form grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=...
        -> {access_token, token_type, expires_in, expiration}
  Chat  https://cloud.ibm.com/apidocs/watsonx-ai#text-chat  (+ IBM's ibm-watsonx-ai SDK payload builder)
        POST {url}/ml/v1/text/chat?version=...  {model_id, messages, project_id|space_id, max_completion_tokens,
        temperature, time_limit, tools?, tool_choice_option?}
        -> {choices: [{message: {role, content, tool_calls: [{id, type, function: {name, arguments(JSON string)}}]},
            finish_reason}], usage}
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

IAM_URL = "https://iam.cloud.ibm.com/identity/token"
DEFAULT_URL = "https://us-south.ml.cloud.ibm.com"
DEFAULT_MODEL = "ibm/granite-4-h-small"   # the Granite instruct chat model listed by foundation_model_specs (us-south)
DEFAULT_VERSION = "2024-03-14"
TOKEN_MARGIN_S = 300                       # refresh the IAM token 5 min before it expires
TIMEOUT_S = 30.0

# transport(method, url, headers, body_bytes, timeout) -> parsed JSON; replaced in tests
Transport = Callable[[str, str, dict, bytes | None, float], dict]


class WatsonxUnavailable(RuntimeError):
    """Any watsonx failure (not configured, network, auth, bad response). Callers fall back to the local engines."""


def _http(method: str, url: str, headers: dict, body: bytes | None, timeout: float) -> dict:
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 - fixed https hosts
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read()[:300].decode("utf-8", "replace")
        raise WatsonxUnavailable(f"HTTP {exc.code} from {urllib.parse.urlsplit(url).netloc}: {detail}") from exc
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise WatsonxUnavailable(f"{type(exc).__name__}: {exc}") from exc


class WatsonxClient:
    def __init__(self, env: dict | None = None, transport: Transport | None = None, clock: Callable[[], float] = time.time):
        e = os.environ if env is None else env
        self.apikey = (e.get("WATSONX_APIKEY") or "").strip()
        self.project_id = (e.get("WATSONX_PROJECT_ID") or "").strip()
        self.space_id = (e.get("WATSONX_SPACE_ID") or "").strip()
        self.url = (e.get("WATSONX_URL") or DEFAULT_URL).strip().rstrip("/")
        self.model_id = (e.get("WATSONX_MODEL_ID") or DEFAULT_MODEL).strip()
        self.version = (e.get("WATSONX_API_VERSION") or DEFAULT_VERSION).strip()
        self._transport = transport or _http
        self._clock = clock
        self._token: str | None = None
        self._token_exp = 0.0
        self._lock = threading.Lock()

    def configured(self) -> bool:
        return bool(self.apikey and (self.project_id or self.space_id))

    # -- auth ---------------------------------------------------------------------------------------------------------
    def token(self) -> str:
        if not self.configured():
            raise WatsonxUnavailable("watsonx is not configured (WATSONX_APIKEY and WATSONX_PROJECT_ID or WATSONX_SPACE_ID)")
        with self._lock:
            if self._token and self._clock() < self._token_exp - TOKEN_MARGIN_S:
                return self._token
            body = urllib.parse.urlencode({"grant_type": "urn:ibm:params:oauth:grant-type:apikey", "apikey": self.apikey}).encode()
            out = self._transport("POST", IAM_URL, {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
                                  body, TIMEOUT_S)
            tok = out.get("access_token") if isinstance(out, dict) else None
            if not tok:
                raise WatsonxUnavailable("IAM response has no access_token")
            self._token = tok
            self._token_exp = self._clock() + float(out.get("expires_in") or 3600)
            return tok

    # -- chat ---------------------------------------------------------------------------------------------------------
    def chat_body(self, messages: list[dict], max_tokens: int, temperature: float, tools: list[dict] | None,
                  tool_choice_option: str | None, time_limit_ms: int) -> dict:
        body: dict[str, Any] = {"model_id": self.model_id, "messages": messages, "max_completion_tokens": max_tokens,
                                "temperature": temperature, "time_limit": time_limit_ms}
        if self.project_id:
            body["project_id"] = self.project_id
        else:
            body["space_id"] = self.space_id
        if tools:
            body["tools"] = tools
            if tool_choice_option:
                body["tool_choice_option"] = tool_choice_option
        return body

    def chat(self, messages: list[dict], *, max_tokens: int = 600, temperature: float = 0.1,
             tools: list[dict] | None = None, tool_choice_option: str | None = None, time_limit_ms: int = 25000) -> dict:
        """One chat turn. Returns {content: str, tool_calls: [{id, name, arguments: dict}], finish_reason, model_id}."""
        tok = self.token()
        url = f"{self.url}/ml/v1/text/chat?{urllib.parse.urlencode({'version': self.version})}"
        body = self.chat_body(messages, max_tokens, temperature, tools, tool_choice_option, time_limit_ms)
        out = self._transport("POST", url, {"Authorization": f"Bearer {tok}", "Content-Type": "application/json",
                                            "Accept": "application/json"}, json.dumps(body).encode(), TIMEOUT_S + 5)
        try:
            choice = out["choices"][0]
            msg = choice.get("message") or {}
        except (KeyError, IndexError, TypeError) as exc:
            raise WatsonxUnavailable("chat response has no choices") from exc
        calls = []
        for tc in msg.get("tool_calls") or []:
            fn = (tc or {}).get("function") or {}
            args = fn.get("arguments")
            if isinstance(args, str):   # documented as a JSON string generated by the model: may be invalid
                try:
                    args = json.loads(args) if args.strip() else {}
                except ValueError:
                    args = {}
            calls.append({"id": tc.get("id", ""), "name": fn.get("name", ""), "arguments": args if isinstance(args, dict) else {}})
        content = msg.get("content") or ""
        if not content.strip() and not calls:
            raise WatsonxUnavailable(f"empty chat response (finish_reason={choice.get('finish_reason')})")
        return {"content": content, "tool_calls": calls, "finish_reason": choice.get("finish_reason"),
                "model_id": out.get("model_id") or self.model_id}


_client: WatsonxClient | None = None


def client() -> WatsonxClient:
    """Process-wide client (shares the cached IAM token). Reads the env on first use."""
    global _client
    if _client is None:
        _client = WatsonxClient()
    return _client


def reset(c: WatsonxClient | None = None) -> None:
    """Swap the process-wide client (tests, or after changing env vars)."""
    global _client
    _client = c


def status() -> dict:
    c = client()
    if c.configured():
        return {"provider": "ibm-watsonx", "model_id": c.model_id}
    return {"provider": "local", "model_id": None}
