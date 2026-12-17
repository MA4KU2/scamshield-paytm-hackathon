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
