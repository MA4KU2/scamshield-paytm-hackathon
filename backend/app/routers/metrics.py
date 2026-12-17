from fastapi import APIRouter

from .. import db
from ..engine import model
from ..schemas import MetricsResponse

router = APIRouter(tags=["metrics"])


@router.get("/metrics", response_model=MetricsResponse)
def metrics() -> MetricsResponse:
    m = model.training_metrics()  # straight from ml/artifacts/metrics.json, never hard-coded
    thresholds = model.thresholds()

    counts = {"pass": 0, "warn": 0, "hard_stop": 0}
    for r in db.all_rows("SELECT decision, COUNT(*) AS n FROM checks GROUP BY decision"):
        counts[r["decision"]] = r["n"]
    agg = db.one("SELECT COUNT(*) AS n, AVG(latency_ms) AS lat, AVG(llm_used) AS llm FROM checks")

    # The user's LAST action on each warned / hard-stopped check.
    acts = db.one(
        """
        SELECT SUM(a.action = 'cancelled') AS cancelled, SUM(a.action = 'proceeded') AS proceeded
        FROM checks c
        JOIN actions a ON a.id = (SELECT MAX(id) FROM actions WHERE txn_id = c.txn_id)
        WHERE c.decision IN ('warn', 'hard_stop')
        """
    )
    mules = db.one("SELECT COUNT(*) AS n FROM payees WHERE mule_flag = 1")

    return MetricsResponse(
        model={
            "test_set_size": m.get("test_set_size", 0),
            "catch_rate": m.get("catch_rate", 0.0),
            "false_positive_rate": m.get("false_positive_rate", 0.0),
            "precision": m.get("precision", 0.0),
            "thresholds": thresholds,
        },
        live={
            "total_checks": agg["n"] or 0,
            "by_decision": counts,
            "cancelled_after_warning": acts["cancelled"] or 0,
            "proceeded_after_warning": acts["proceeded"] or 0,
            "avg_latency_ms": round(agg["lat"] or 0),
            "llm_call_rate": round(agg["llm"] or 0.0, 3),
        },
        mule_accounts_flagged=mules["n"] or 0,
    )
