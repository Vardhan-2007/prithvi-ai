"""Granite RAG assistant: guards run before any model call, citations are post-checked, every failure falls back to the
extractive answer (watsonx mocked; no network)."""
from fastapi.testclient import TestClient

from services import assistant, watsonx as wx

ENV = {"WATSONX_APIKEY": "k", "WATSONX_PROJECT_ID": "p"}


class FakeWx(wx.WatsonxClient):
    """A configured client whose chat() returns canned replies and records the messages it was sent."""

    def __init__(self, replies=(), fail=False, env=ENV):
        super().__init__(env=env)
        self.replies, self.fail, self.sent = list(replies), fail, []

    def chat(self, messages, **kw):
        self.sent.append(messages)
        if self.fail:
            raise wx.WatsonxUnavailable("HTTP 503")
        return {"content": self.replies.pop(0), "tool_calls": [], "finish_reason": "stop", "model_id": "ibm/granite-4-h-small"}


def test_no_keys_gives_todays_extractive_answer_unchanged():
    from rag.answer.compose import answer_query
    q = "What does drainage blockage mean?"
    out = assistant.ask(q, None, "te", client=wx.WatsonxClient(env={}))
    assert out["mode"] == "extractive" and out["model_id"] is None and out["answer_language"] == "en"
    base = answer_query(assistant.index(), q)
    assert out["answer"] == base["answer"] and out["citations"] == base["citations"]


def test_granite_answer_is_cited_and_grounded_in_retrieved_sources():
    fake = FakeWx(["Blocking marks proxy inlets as unavailable [1]. It is a sensitivity assumption [1]."])
    out = assistant.ask("What does drainage blockage mean?", "60 mm over 3 h", "en", client=fake)
    assert out["mode"] == "granite-rag" and out["model_id"] == "ibm/granite-4-h-small" and not out["abstained"]
    assert [c["n"] for c in out["citations"]] == [1] and out["citations"][0]["doc_id"] == "doc-drainage"
    system, user = fake.sent[0]
    assert system["role"] == "system" and "ONLY from the numbered SOURCES" in system["content"] and "evacuation" in system["content"]
    assert user["content"].startswith("SOURCES:\n[1] ") and "QUESTION: What does drainage blockage mean?" in user["content"]
    assert "60 mm over 3 h" in user["content"] and "Answer in English." in user["content"]


def test_invalid_citation_numbers_are_dropped():
    fake = FakeWx(["Inlets are proxies [1][9]. Also [2, 7] and [12]."])
    out = assistant.ask("What does drainage blockage mean?", None, client=fake)
    assert out["mode"] == "granite-rag"
    assert "[9]" not in out["answer"] and "[12]" not in out["answer"] and "7" not in out["answer"]
    assert out["answer"].startswith("Inlets are proxies [1].")
    for c in out["citations"]:
        assert f"[{c['n']}" in out["answer"] or f", {c['n']}]" in out["answer"]


def test_check_citations_unit():
    text, used = assistant.check_citations("A [1]. B [3]. C [1, 2, 5]. D[4]", 2)
    assert used == {1, 2} and text == "A [1]. B. C [1, 2]. D"


def test_answer_without_valid_citation_falls_back_to_extractive():
    for reply in ("I don't know from the loaded documents.", "Inlets are proxies [42]."):
        out = assistant.ask("What does drainage blockage mean?", None, client=FakeWx([reply]))
        assert out["mode"] == "extractive" and out["citations"] and "[1]" in out["answer"]
        assert out["fallback_reason"] == "Granite answer had no valid citation"


def test_watsonx_failure_falls_back_to_extractive():
    out = assistant.ask("What does the risk index mean?", None, client=FakeWx(fail=True))
    assert out["mode"] == "extractive" and not out["abstained"] and out["fallback_reason"].startswith("watsonx unavailable")


def test_safety_and_off_topic_questions_never_call_granite():
    fake = FakeWx(["should not be used [1]"])
    for q in ("Should I evacuate now?", "Am I safe here?", "Will my house flood tomorrow?"):
        out = assistant.ask(q, None, client=fake)
        assert out["abstained"] and "cannot tell you whether a place is safe" in out["answer"] and out["mode"] == "extractive"
    out = assistant.ask("who won the cricket world cup", None, client=fake)
    assert out["abstained"] and out["citations"] == []
    assert fake.sent == []


def test_telugu_safety_question_is_refused_before_any_model_call():
    fake = FakeWx(["x [1]"])
    for q in ("మేము ఇప్పుడు తరలి వెళ్ళాలా?", "నేను సురక్షితంగా ఉన్నానా?", "మా ఇల్లు రేపు మునిగిపోతుందా?"):
        out = assistant.ask(q, None, "te", client=fake)
        assert out["abstained"] and "cannot tell you whether a place is safe" in out["answer"]
    assert fake.sent == []


def test_telugu_question_is_translated_for_retrieval_and_answered_in_telugu():
    fake = FakeWx(["What does drainage blockage mean?", "ఇవి ప్రాక్సీ ఇన్‌లెట్లు మాత్రమే [1]."])
    out = assistant.ask("ఇక్కడ డ్రైనేజీ అడ్డంకి అంటే ఏమిటి?", None, "te", client=fake)
    assert out["mode"] == "granite-rag" and out["answer_language"] == "te" and out["citations"][0]["doc_id"] == "doc-drainage"
    assert len(fake.sent) == 2 and "Translate" in fake.sent[0][0]["content"]
    assert "Answer in Telugu" in fake.sent[1][1]["content"] and "(English: What does drainage blockage mean?)" in fake.sent[1][1]["content"]


def test_translated_safety_question_is_still_refused():
    fake = FakeWx(["Should I evacuate my family now?"])
    out = assistant.ask("ఇప్పుడు ఏం చేయాలి కుటుంబంతో వెళ్ళిపోవాలా?", None, "te", client=fake)
    assert out["abstained"] and len(fake.sent) == 1  # only the translation call


def test_new_corpus_documents_are_retrievable():
    from rag.answer.compose import retrieve
    ix = assistant.index()
    expect = {"When should drain desilting be finished before the monsoon?": {"doc-ndma-uf", "doc-ward-checklist"},
              "What counts as very heavy rainfall?": {"doc-imd-rain"},
              "How are storm water drains designed?": {"doc-ndma-uf", "doc-cpheeo-swd"},
              "How many rain gauges does NDMA recommend?": {"doc-ndma-uf"}}
    for q, docs in expect.items():
        got = {c["doc_id"] for _s, _c, c in retrieve(ix, q, 4)}
        assert got & docs, q


def test_api_accepts_answer_language_and_returns_mode():
    from main import app
    c = TestClient(app)
    try:
        wx.reset(wx.WatsonxClient(env={}))
        r = c.post("/api/v1/assistant/query", json={"query": "What does the risk index mean?", "answer_language": "te"}).json()
        assert r["mode"] == "extractive" and r["citations"] and r["model_id"] is None
        assert c.post("/api/v1/assistant/query", json={"query": "risk index", "answer_language": "fr"}).status_code == 422
    finally:
        wx.reset(None)
