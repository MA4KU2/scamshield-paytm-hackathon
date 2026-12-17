from fastapi import APIRouter

from .. import db
from ..engine import scorer
from ..errors import ApiError
from ..schemas import ActionRequest, CheckPaymentRequest, CheckPaymentResponse, OkResponse
from ..timeutil import now_iso

router = APIRouter(tags=["payments"])


@router.post("/check-payment", response_model=CheckPaymentResponse)
def check_payment(req: CheckPaymentRequest) -> CheckPaymentResponse:
    return scorer.check_payment(req)


@router.post("/payments/{txn_id}/action", response_model=OkResponse)
def record_action(txn_id: str, req: ActionRequest) -> OkResponse:
    row = db.one("SELECT txn_id, user_id, payee_vpa, amount, decision FROM checks WHERE txn_id = ?", (txn_id,))
    if row is None:
        raise ApiError(404, "TXN_NOT_FOUND", f"No payment check with id {txn_id}")
    ts = now_iso()
    with db.tx() as conn:
        conn.execute("INSERT INTO actions (txn_id, action, ts) VALUES (?, ?, ?)", (txn_id, req.action, ts))
        # A payment the user went ahead with after a clean `pass` becomes payee history.
        # Warned/hard-stopped payments are not counted as "known payee" so a scammer
        # cannot become trusted just because one victim pushed through a warning.
        if req.action == "proceeded" and row["decision"] == "pass":
            conn.execute(
                "INSERT INTO payment_history (user_id, payee_vpa, amount, ts) VALUES (?, ?, ?, ?)",
                (row["user_id"], row["payee_vpa"], row["amount"], ts),
            )
    return OkResponse()
