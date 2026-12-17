from fastapi import APIRouter

from .. import db
from ..engine import mule
from ..errors import ApiError
from ..schemas import FeedbackRequest, OkResponse
from ..timeutil import now_iso

router = APIRouter(tags=["feedback"])


@router.post("/feedback", response_model=OkResponse)
def feedback(req: FeedbackRequest) -> OkResponse:
    row = db.one("SELECT txn_id, user_id, payee_vpa FROM checks WHERE txn_id = ?", (req.txn_id,))
    if row is None:
        raise ApiError(404, "TXN_NOT_FOUND", f"No payment check with id {req.txn_id}")
    ts = now_iso()
    with db.tx() as conn:
        conn.execute("INSERT INTO feedback (txn_id, outcome, ts) VALUES (?, ?, ?)", (req.txn_id, req.outcome, ts))
        if req.outcome == "scam":
            # One report per (payee, reporter): repeat reports from the same user don't inflate the count.
            conn.execute(
                "INSERT OR IGNORE INTO reports (payee_vpa, reporter_id, txn_id, ts) VALUES (?, ?, ?, ?)",
                (row["payee_vpa"], row["user_id"], req.txn_id, ts),
            )
    if req.outcome == "scam":
        mule.recompute(row["payee_vpa"])
    return OkResponse()
