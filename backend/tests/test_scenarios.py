"""The 4 demo scenarios must give their expected decision, every run, in every language."""
import copy

import pytest

from app.demo_data import SCENARIOS


@pytest.mark.parametrize("lang", ["en", "hi", "mr"])
@pytest.mark.parametrize("scenario", SCENARIOS, ids=[s["id"] for s in SCENARIOS])
def test_scenario_decision_is_deterministic(fresh_db, scenario, lang):
    body = copy.deepcopy(scenario["payload"])
    body["language"] = lang
    results = [fresh_db.post("/api/v1/check-payment", json=body).json() for _ in range(3)]
    assert {r["decision"] for r in results} == {scenario["expected_decision"]}
    assert len({r["risk_score"] for r in results}) == 1
    for r in results:
        if r["decision"] == "pass":
            assert r["warning"] is None and r["cooloff_seconds"] == 0
        else:
            assert r["warning"]["language"] == lang and r["warning"]["title"] and r["warning"]["message"]
        if r["decision"] == "hard_stop":
            assert r["cooloff_seconds"] > 0


def test_served_scenarios_match_expected(client):
    items = client.get("/api/v1/demo/scenarios").json()["items"]
    assert [i["id"] for i in items] == ["collect_kyc", "fake_customer_care", "digital_arrest", "normal_kirana"]
    for item in items:
        r = client.post("/api/v1/check-payment", json=item["payload"]).json()
        assert r["decision"] == item["expected_decision"], item["id"]


def test_scenarios_survive_feedback_and_actions(fresh_db):
    """Running the demo, reporting / proceeding, and re-running must not flip any decision."""
    c = fresh_db
    for _ in range(2):
        for sc in SCENARIOS:
            r = c.post("/api/v1/check-payment", json=sc["payload"]).json()
            assert r["decision"] == sc["expected_decision"], sc["id"]
            c.post(f"/api/v1/payments/{r['txn_id']}/action", json={"action": "proceeded"})
            c.post("/api/v1/feedback", json={"txn_id": r["txn_id"], "outcome": "scam"})
