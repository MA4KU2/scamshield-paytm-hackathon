"""Every endpoint in docs/API_CONTRACT.md exists and returns exactly the contract shape."""
import time

from app.demo_data import SCENARIOS
from app.schemas import (
    CheckPaymentResponse, ComplaintList, ComplaintResponse, DemoScenarioList, HealthResponse,
    MetricsResponse, OkResponse,
)

KYC = SCENARIOS[0]["payload"]
KIRANA = SCENARIOS[3]["payload"]

CHECK_KEYS = {"txn_id", "risk_score", "decision", "scam_type", "reasons", "warning", "cooloff_seconds",
              "llm_used", "latency_ms"}


def assert_error(resp, status, code=None):
    assert resp.status_code == status
    body = resp.json()
    assert set(body) == {"error"} and set(body["error"]) == {"code", "message"}
    if code:
        assert body["error"]["code"] == code


def test_health(client):
    body = client.get("/api/v1/health").json()
    HealthResponse.model_validate(body)
    assert set(body) == {"ok", "model_loaded", "llm_available", "demo_mode"}
    assert body["model_loaded"] is True


def test_check_payment_shape(client):
    r = client.post("/api/v1/check-payment", json=KYC)
    assert r.status_code == 200
    body = r.json()
    CheckPaymentResponse.model_validate(body)
    assert set(body) == CHECK_KEYS
    assert body["txn_id"].startswith("t_")
    assert set(body["warning"]) == {"title", "message", "language", "audio_url"}
    assert len(body["reasons"]) <= 4
    weights = [x["weight"] for x in body["reasons"]]
    assert weights == sorted(weights, reverse=True)
    assert all(set(x) == {"code", "label", "weight"} for x in body["reasons"])


def test_reason_labels_in_requested_language(client):
    body = client.post("/api/v1/check-payment", json={**KYC, "language": "hi"}).json()
    assert any("ऀ" <= ch <= "ॿ" for ch in body["reasons"][0]["label"])  # Devanagari


def test_pass_has_null_warning(client):
    body = client.post("/api/v1/check-payment", json=KIRANA).json()
    assert body["decision"] == "pass" and body["warning"] is None and body["cooloff_seconds"] == 0


def test_nullable_fields_accepted(client):
    body = {**KIRANA, "note": None, "shared_message": None, "payee_name": None}
    assert client.post("/api/v1/check-payment", json=body).status_code == 200


def test_validation_errors_use_contract_shape(client):
    assert_error(client.post("/api/v1/check-payment", json={"user_id": "u"}), 422, "VALIDATION_ERROR")
    assert_error(client.post("/api/v1/check-payment", json={**KIRANA, "txn_type": "steal"}), 422, "VALIDATION_ERROR")
    assert_error(client.post("/api/v1/check-payment", json={**KIRANA, "language": "fr"}), 422, "VALIDATION_ERROR")
    assert_error(client.post("/api/v1/check-payment", json={**KIRANA, "amount": -5}), 422, "VALIDATION_ERROR")
    assert_error(client.post("/api/v1/feedback", json={"txn_id": "x", "outcome": "maybe"}), 422, "VALIDATION_ERROR")
    assert_error(client.get("/api/v1/nope"), 404)


def test_action_and_feedback(client):
    txn = client.post("/api/v1/check-payment", json=KYC).json()["txn_id"]
    r = client.post(f"/api/v1/payments/{txn}/action", json={"action": "cancelled"})
    assert r.status_code == 200 and r.json() == {"ok": True}
    OkResponse.model_validate(r.json())
    r = client.post("/api/v1/feedback", json={"txn_id": txn, "outcome": "scam"})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert_error(client.post("/api/v1/payments/t_missing/action", json={"action": "cancelled"}), 404, "TXN_NOT_FOUND")
    assert_error(client.post("/api/v1/feedback", json={"txn_id": "t_missing", "outcome": "scam"}), 404)


def test_complaints_flow(client):
    txn = client.post("/api/v1/check-payment", json=KYC).json()["txn_id"]
    r = client.post("/api/v1/complaints", json={
        "txn_id": txn, "language": "en",
        "victim_statement": "Someone called saying my KYC is expiring and asked me to accept a request."})
    assert r.status_code == 201
    c = r.json()
    ComplaintResponse.model_validate(c)
    assert set(c) == {"complaint_id", "status", "draft_text", "evidence", "next_steps", "created_at"}
    assert set(c["evidence"]) == {"txn_id", "payee_vpa", "amount", "timestamp", "risk_score", "scam_type",
                                  "payee_report_count"}
    assert c["status"] == "draft" and c["complaint_id"].startswith("c_")
    assert txn in c["draft_text"] and KYC["payee_vpa"] in c["draft_text"]
    assert any("1930" in s for s in c["next_steps"])

    got = client.get(f"/api/v1/complaints/{c['complaint_id']}")
    assert got.status_code == 200 and got.json() == c
    items = client.get("/api/v1/complaints", params={"user_id": KYC["user_id"]}).json()
    ComplaintList.model_validate(items)
    assert c["complaint_id"] in [i["complaint_id"] for i in items["items"]]
    assert client.get("/api/v1/complaints", params={"user_id": "nobody"}).json() == {"items": []}
    assert_error(client.get("/api/v1/complaints/c_missing"), 404, "COMPLAINT_NOT_FOUND")
    assert_error(client.post("/api/v1/complaints", json={"txn_id": "t_missing", "victim_statement": "x"}), 404)


def test_metrics_shape_and_live_counts(fresh_db):
    c = fresh_db
    before = c.get("/api/v1/metrics").json()
    MetricsResponse.model_validate(before)
    assert set(before) == {"model", "live", "mule_accounts_flagged"}
    assert set(before["live"]["by_decision"]) == {"pass", "warn", "hard_stop"}
    assert before["model"]["test_set_size"] > 0 and 0 < before["model"]["catch_rate"] <= 1
    assert before["model"]["thresholds"] == {"warn": 40, "hard_stop": 70}
    assert before["mule_accounts_flagged"] == 3

    txn = c.post("/api/v1/check-payment", json=KYC).json()["txn_id"]
    c.post(f"/api/v1/payments/{txn}/action", json={"action": "cancelled"})
    c.post("/api/v1/check-payment", json=KIRANA)
    after = c.get("/api/v1/metrics").json()["live"]
    assert after["total_checks"] == before["live"]["total_checks"] + 2
    assert after["by_decision"]["hard_stop"] == before["live"]["by_decision"]["hard_stop"] + 1
    assert after["cancelled_after_warning"] == before["live"]["cancelled_after_warning"] + 1


def test_metrics_come_from_training_artifacts(client):
    import json

    from app import config
    trained = json.loads((config.ARTIFACTS_DIR / "metrics.json").read_text())
    served = client.get("/api/v1/metrics").json()["model"]
    for k in ("test_set_size", "catch_rate", "false_positive_rate", "precision"):
        assert served[k] == trained[k]


def test_demo_scenarios_shape(client):
    body = client.get("/api/v1/demo/scenarios").json()
    DemoScenarioList.model_validate(body)
    assert len(body["items"]) == 4


def test_cors_allows_vite_dev_server(client):
    r = client.options("/api/v1/check-payment", headers={
        "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_static_audio_mount(client):
    assert client.get("/static/audio/doesnotexist.mp3").status_code == 404


def test_latency_p95_without_llm(client):
    times = []
    for _ in range(40):
        t = time.perf_counter()
        r = client.post("/api/v1/check-payment", json=KIRANA)
        times.append((time.perf_counter() - t) * 1000)
        assert r.status_code == 200
    p95 = sorted(times)[int(len(times) * 0.95) - 1]
    assert p95 < 300, f"p95={p95:.0f}ms"
