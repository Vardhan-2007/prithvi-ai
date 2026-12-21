"""watsonx.ai client: IAM token caching, chat request shape, response parsing and failure -> local fallback (no network)."""
import json
import urllib.parse

import pytest
from fastapi.testclient import TestClient

from services import watsonx as wx

ENV = {"WATSONX_APIKEY": "test-key", "WATSONX_PROJECT_ID": "proj-1", "WATSONX_URL": "https://eu-de.ml.cloud.ibm.com/"}


class FakeTransport:
    def __init__(self, chat_reply=None, iam_reply=None):
        self.calls = []
        self.chat_reply = chat_reply if chat_reply is not None else {"model_id": "ibm/granite-4-h-small", "choices": [
            {"index": 0, "message": {"role": "assistant", "content": "Hello [1]"}, "finish_reason": "stop"}]}
        self.iam_reply = iam_reply or {"access_token": "tok-1", "token_type": "Bearer", "expires_in": 3600, "expiration": 0}

    def __call__(self, method, url, headers, body, timeout):
        self.calls.append({"method": method, "url": url, "headers": headers, "body": body, "timeout": timeout})
        if url.startswith(wx.IAM_URL):
            return self.iam_reply
        return self.chat_reply


class Clock:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


def test_not_configured_without_key_or_project():
    assert not wx.WatsonxClient(env={}).configured()
    assert not wx.WatsonxClient(env={"WATSONX_APIKEY": "k"}).configured()
    assert wx.WatsonxClient(env={"WATSONX_APIKEY": "k", "WATSONX_SPACE_ID": "s"}).configured()
    with pytest.raises(wx.WatsonxUnavailable):
        wx.WatsonxClient(env={}).chat([{"role": "user", "content": "hi"}])


def test_iam_request_and_token_cached_until_near_expiry():
    t, clock = FakeTransport(), Clock()
    c = wx.WatsonxClient(env=ENV, transport=t, clock=clock)
    assert c.token() == "tok-1"
    iam = t.calls[0]
    assert iam["method"] == "POST" and iam["url"] == "https://iam.cloud.ibm.com/identity/token"
    assert iam["headers"]["Content-Type"] == "application/x-www-form-urlencoded"
    form = urllib.parse.parse_qs(iam["body"].decode())
    assert form == {"grant_type": ["urn:ibm:params:oauth:grant-type:apikey"], "apikey": ["test-key"]}
    clock.t += 3000                     # 50 min later: still cached
    c.token()
    assert len(t.calls) == 1
    clock.t += 400                      # inside the 5-minute margin: refresh
    t.iam_reply = {**t.iam_reply, "access_token": "tok-2"}
    assert c.token() == "tok-2" and len(t.calls) == 2


def test_chat_request_body_shape():
    t = FakeTransport()
    c = wx.WatsonxClient(env={**ENV, "WATSONX_MODEL_ID": "ibm/granite-x"}, transport=t)
    tools = [{"type": "function", "function": {"name": "f", "description": "d", "parameters": {"type": "object", "properties": {}}}}]
    out = c.chat([{"role": "user", "content": "hi"}], max_tokens=50, temperature=0.0, tools=tools, tool_choice_option="auto")
    call = t.calls[-1]
    assert call["url"] == "https://eu-de.ml.cloud.ibm.com/ml/v1/text/chat?version=2024-03-14"
    assert call["headers"]["Authorization"] == "Bearer tok-1"
    body = json.loads(call["body"])
    assert body == {"model_id": "ibm/granite-x", "messages": [{"role": "user", "content": "hi"}], "project_id": "proj-1",
                    "max_completion_tokens": 50, "temperature": 0.0, "time_limit": 25000, "tools": tools, "tool_choice_option": "auto"}
    assert out["content"] == "Hello [1]" and out["tool_calls"] == [] and out["finish_reason"] == "stop"


def test_space_id_used_when_no_project():
    t = FakeTransport()
    c = wx.WatsonxClient(env={"WATSONX_APIKEY": "k", "WATSONX_SPACE_ID": "sp"}, transport=t)
    c.chat([{"role": "user", "content": "hi"}])
    body = json.loads(t.calls[-1]["body"])
    assert body["space_id"] == "sp" and "project_id" not in body and "tools" not in body


def test_tool_call_arguments_are_parsed_from_json_string():
    reply = {"choices": [{"message": {"role": "assistant", "content": "", "tool_calls": [
        {"id": "c1", "type": "function", "function": {"name": "get_forecast", "arguments": "{\"hours\": 24}"}},
        {"id": "c2", "type": "function", "function": {"name": "top_zones", "arguments": "not json"}}]}, "finish_reason": "tool_calls"}]}
    c = wx.WatsonxClient(env=ENV, transport=FakeTransport(chat_reply=reply))
    out = c.chat([{"role": "user", "content": "go"}])
    assert out["tool_calls"] == [{"id": "c1", "name": "get_forecast", "arguments": {"hours": 24}},
                                 {"id": "c2", "name": "top_zones", "arguments": {}}]


@pytest.mark.parametrize("reply", [{}, {"choices": []}, {"choices": [{"message": {"content": "  "}, "finish_reason": "length"}]}])
def test_bad_chat_responses_raise_unavailable(reply):
    c = wx.WatsonxClient(env=ENV, transport=FakeTransport(chat_reply=reply))
    with pytest.raises(wx.WatsonxUnavailable):
        c.chat([{"role": "user", "content": "hi"}])


def test_iam_failure_raises_unavailable():
    def boom(*a):
        raise wx.WatsonxUnavailable("HTTP 400 from iam.cloud.ibm.com")
    with pytest.raises(wx.WatsonxUnavailable):
        wx.WatsonxClient(env=ENV, transport=boom).chat([{"role": "user", "content": "hi"}])
    with pytest.raises(wx.WatsonxUnavailable):
        wx.WatsonxClient(env=ENV, transport=FakeTransport(iam_reply={"errorCode": "BXNIM0415E"})).token()


def test_status_endpoint_reports_provider_without_secrets():
    from main import app
    c = TestClient(app)
    try:
        wx.reset(wx.WatsonxClient(env={}))
        assert c.get("/api/v1/ai/status").json() == {"provider": "local", "model_id": None}
        wx.reset(wx.WatsonxClient(env=ENV))
        s = c.get("/api/v1/ai/status").json()
        assert s == {"provider": "ibm-watsonx", "model_id": wx.DEFAULT_MODEL}
        assert "test-key" not in json.dumps(s) and "proj-1" not in json.dumps(s)
    finally:
        wx.reset(None)
