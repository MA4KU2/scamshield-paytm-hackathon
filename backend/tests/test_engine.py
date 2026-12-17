"""Guardrails, mule detector, privacy and LLM fallback/cache behaviour."""
import json

from app import config, db
from app.demo_data import SCENARIOS
from app.engine import guardrails, llm, mule

KIRANA = SCENARIOS[3]["payload"]


def test_guardrails_only_raise():
    assert guardrails.apply(10, mule_flag=True, txn_type="send", note=None, shared_message=None)[0] == 75
    assert guardrails.apply(90, mule_flag=True, txn_type="send", note=None, shared_message=None)[0] == 90
    score, fired = guardrails.apply(20, mule_flag=False, txn_type="collect", note="refund - enter PIN to receive",
                                    shared_message=None)
    assert score == 80 and "COLLECT_PROMISES_MONEY" in fired
    assert guardrails.apply(20, mule_flag=False, txn_type="send", note="refund", shared_message=None)[0] == 20
    assert guardrails.text_promises_money("आपको पैसे मिलेंगे")


def test_mule_flag_after_three_distinct_reporters(fresh_db):
    c = fresh_db
    vpa = "brand.new.scammer@ybl"
    for uid in ("u_demo_1", "u_demo_2", "u_demo_3"):
        txn = c.post("/api/v1/check-payment", json={**KIRANA, "user_id": uid, "payee_vpa": vpa}).json()["txn_id"]
        # the same user reporting twice counts once
        c.post("/api/v1/feedback", json={"txn_id": txn, "outcome": "scam"})
        c.post("/api/v1/feedback", json={"txn_id": txn, "outcome": "scam"})
        flagged = db.one("SELECT mule_flag FROM payees WHERE vpa = ?", (vpa,))
        assert bool(flagged and flagged["mule_flag"]) == (uid == "u_demo_3")
    assert mule.report_count(vpa) == 3
    r = c.post("/api/v1/check-payment", json={**KIRANA, "payee_vpa": vpa}).json()
    assert r["risk_score"] >= 75 and r["decision"] == "hard_stop"
    assert "MULE_ACCOUNT" in [x["code"] for x in r["reasons"]]


def test_mule_flag_from_many_risky_first_time_payers(fresh_db):
    c = fresh_db
    vpa = "fresh.mule@okaxis"
    risky = {**SCENARIOS[0]["payload"], "payee_vpa": vpa}
    users = [f"u_victim_{i}" for i in range(5)]
    for i, uid in enumerate(users):
        c.post("/api/v1/check-payment", json={**risky, "user_id": uid})
        row = db.one("SELECT mule_flag FROM payees WHERE vpa = ?", (vpa,))
        assert bool(row and row["mule_flag"]) == (i == 4)


def test_shared_message_stored_only_with_consent(fresh_db):
    c = fresh_db
    body = {**SCENARIOS[2]["payload"]}
    with_consent = c.post("/api/v1/check-payment", json=body).json()["txn_id"]
    without = c.post("/api/v1/check-payment", json={**body, "user_id": "u_unknown"}).json()["txn_id"]
    assert db.one("SELECT shared_message FROM checks WHERE txn_id = ?", (with_consent,))["shared_message"]
    assert db.one("SELECT shared_message FROM checks WHERE txn_id = ?", (without,))["shared_message"] is None


def test_keyword_fallback_reads_scenarios():
    v = llm.classify_text("KYC refund - enter PIN to receive", "your KYC is expiring today", "KYC Support Desk")
    assert v["is_scam_text"] and v["source"] == "keyword_fallback"
    v = llm.classify_text(None, "CBI arrest warrant, stay on video call", None)
    assert v["scam_type"] == "digital_arrest"
    assert not llm.classify_text("groceries", None, "Sharma Kirana")["is_scam_text"]


def test_cached_llm_output_is_used_offline():
    payload = {"note": "pay for parcel", "shared_message": "", "payee_name": ""}
    path = llm._cache_path("classify", payload)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"is_scam_text": True, "scam_type": "impersonation", "confidence": 0.8,
                                "red_flags": ["courier impersonation"]}))
    v = llm.classify_text("pay for parcel", None, None)
    assert v["source"] == "cache" and v["scam_type"] == "impersonation"
    path.unlink()


def test_llm_disabled_in_tests():
    assert config.LLM_DISABLED and not llm.is_available()


def test_warning_fallback_says_money_leaves():
    w = llm.write_warning("collect_request_scam", ["COLLECT_REQUEST"], "en", 4999, "KYC Desk")
    assert w["source"] == "template" and "LEAVE" in w["message"]


# ---------- provider chain (Groq / OpenRouter), exercised through a mock HTTP server ----------
import httpx  # noqa: E402
import pytest  # noqa: E402


@pytest.fixture()
def mock_providers(monkeypatch, tmp_path):
    calls = []

    def install(handler):
        monkeypatch.setattr(config, "LLM_DISABLED", False)
        monkeypatch.setattr(config, "LLM_PROVIDERS", ["groq", "openrouter"])
        monkeypatch.setattr(config, "GROQ_API_KEY", "test-groq")
        monkeypatch.setattr(config, "OPENROUTER_API_KEY", "test-or")
        monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
        monkeypatch.setattr(llm, "_skip_until", {})

        def wrapped(request):
            calls.append((request.url.host, json.loads(request.content)))
            return handler(request)
        monkeypatch.setattr(llm, "_http", httpx.Client(transport=httpx.MockTransport(wrapped)))
        return calls
    return install


def _reply(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}, "finish_reason": "stop"}]})


def test_groq_json_reply_is_parsed_and_cached(mock_providers):
    calls = mock_providers(lambda r: _reply(
        '```json\n{"is_scam_text": true, "scam_type": "kyc_scam", "confidence": 0.93, '
        '"red_flags": ["KYC expiring", "refund via collect"]}\n```'))
    v = llm.classify_text("KYC refund", "kyc expiring", None)
    assert v["source"] == "llm" and v["scam_type"] == "kyc_scam" and v["confidence"] == 0.93
    host, body = calls[0]
    assert host == "api.groq.com" and body["response_format"] == {"type": "json_object"}
    assert body["temperature"] == 0 and '"scam_type"' in body["messages"][0]["content"]
    assert llm.classify_text("KYC refund", "kyc expiring", None)["source"] == "cache"
    assert len(calls) == 1


def test_rate_limited_groq_falls_through_to_openrouter(mock_providers):
    def handler(request):
        if request.url.host == "api.groq.com":
            return httpx.Response(429, json={"error": "rate limited"})
        return _reply('{"title": "Stop! Scam", "message": "Money will LEAVE your account. Cut the call."}')
    calls = mock_providers(handler)
    w = llm.write_warning("kyc_scam", ["ON_CALL"], "en", 999, None)
    assert w["source"] == "llm" and w["title"] == "Stop! Scam"
    assert [c[0] for c in calls] == ["api.groq.com", "openrouter.ai"]
    assert llm.last_provider().startswith("openrouter:")
    # groq is now on a short backoff: the next call goes straight to openrouter
    llm.write_warning("digital_arrest", ["ON_CALL"], "en", 999, None)
    assert calls[-1][0] == "openrouter.ai" and len(calls) == 3


def test_bad_json_from_all_providers_uses_fallback(mock_providers):
    mock_providers(lambda r: _reply("sorry, I cannot help with that"))
    v = llm.classify_text(None, "CBI arrest warrant, stay on video call", None)
    assert v["source"] == "keyword_fallback" and v["scam_type"] == "digital_arrest"


def test_unreachable_provider_is_skipped(mock_providers):
    def handler(request):
        raise httpx.ConnectError("no network")
    calls = mock_providers(handler)
    llm.classify_text("x1", None, None)
    llm.classify_text("x2", None, None)
    assert len(calls) == 2  # one try per provider, then both are on the offline backoff
    assert not llm.is_available()
