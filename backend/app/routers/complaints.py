"""Post-fraud complaint drafts. These are DRAFTS the victim submits themselves:
nothing is ever filed to cybercrime.gov.in, 1930 or a bank by this service."""
import json
from typing import Optional

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from .. import db, ids
from ..engine import llm, mule, templates
from ..errors import ApiError
from ..schemas import ComplaintList, ComplaintRequest, ComplaintResponse
from ..timeutil import now_iso, parse_local_time

router = APIRouter(tags=["complaints"])


def _to_response(row) -> ComplaintResponse:
    return ComplaintResponse(
        complaint_id=row["complaint_id"],
        status=row["status"],
        draft_text=row["draft_text"],
        evidence=json.loads(row["evidence_json"]),
        next_steps=json.loads(row["next_steps_json"]),
        created_at=row["created_at"],
    )


@router.post("/complaints", response_model=ComplaintResponse, status_code=201)
def create_complaint(req: ComplaintRequest):
    check = db.one("SELECT * FROM checks WHERE txn_id = ?", (req.txn_id,))
    if check is None:
        raise ApiError(404, "TXN_NOT_FOUND", f"No payment check with id {req.txn_id}")

    when = parse_local_time(check["local_time"])
    txn = {
        "txn_id": check["txn_id"],
        "payee_vpa": check["payee_vpa"],
        "payee_name": check["payee_name"],
        "amount": check["amount"],
        "txn_type": check["txn_type"],
        "scam_type": check["scam_type"],
        "timestamp": check["local_time"],
        "when_text": when.strftime("%d %b %Y at %H:%M") + " IST",
    }
    draft = llm.draft_complaint(txn, req.victim_statement, req.language)
    evidence = {
        "txn_id": check["txn_id"],
        "payee_vpa": check["payee_vpa"],
        "amount": check["amount"],
        "timestamp": check["local_time"],
        "risk_score": check["risk_score"],
        "scam_type": check["scam_type"],
        "payee_report_count": mule.report_count(check["payee_vpa"]),
    }
    row = {
        "complaint_id": ids.complaint_id(),
        "txn_id": check["txn_id"],
        "user_id": check["user_id"],
        "victim_statement": req.victim_statement,
        "language": req.language,
        "status": "draft",
        "draft_text": draft,
        "evidence_json": db.dumps(evidence),
        "next_steps_json": db.dumps(templates.NEXT_STEPS[req.language]),
        "created_at": now_iso(),
    }
    db.execute(
        f"INSERT INTO complaints ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})",
        tuple(row.values()),
    )
    return _to_response(row)


@router.get("/complaints/{complaint_id}", response_model=ComplaintResponse)
def get_complaint(complaint_id: str):
    row = db.one("SELECT * FROM complaints WHERE complaint_id = ?", (complaint_id,))
    if row is None:
        raise ApiError(404, "COMPLAINT_NOT_FOUND", f"No complaint with id {complaint_id}")
    return _to_response(row)


@router.get("/complaints", response_model=ComplaintList)
def list_complaints(user_id: Optional[str] = Query(default=None)):
    if not user_id:
        raise ApiError(422, "VALIDATION_ERROR", "user_id query parameter is required")
    rows = db.all_rows("SELECT * FROM complaints WHERE user_id = ? ORDER BY created_at DESC, complaint_id DESC", (user_id,))
    return ComplaintList(items=[_to_response(r) for r in rows])
