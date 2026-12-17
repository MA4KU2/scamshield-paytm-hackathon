"""The /check-payment pipeline:

features (DB) -> ML model -> [LLM reads text] -> blend -> guardrails (raise only)
-> decision (tuned thresholds) -> [LLM warning + TTS] -> log -> response
"""
from __future__ import annotations

import time

from .. import config, db, ids
from ..schemas import CheckPaymentRequest, CheckPaymentResponse
from ..timeutil import now_iso
from . import features, guardrails, llm, model, mule, templates, tts

LLM_BAND = (40, 70)          # model scores where the model alone is unsure
MODEL_WEIGHT, LLM_WEIGHT = 0.6, 0.4
MIN_REASON_WEIGHT = 0.03
MIN_CONTRIBUTION = 0.01   # in p_scam units

# Map the strongest behavioural signal to a scam type when the text gives no answer.
def _infer_scam_type(raw: dict, contrib: dict[str, float]) -> str:
    if raw["is_collect_request"]:
        return "collect_request_scam"
    if raw["on_active_call"] and raw["amount_ratio"] >= 20:
        return "digital_arrest"
    if raw["on_active_call"]:
        return "fake_customer_care"
    return "unknown"


def _reasons(contrib: dict[str, float], text: dict | None, model_share: float,
             fired: list[str], language: str) -> list[dict]:
    # Shapley values in probability units; ignore features that barely moved p_scam.
    contrib = {f: c for f, c in contrib.items() if c >= MIN_CONTRIBUTION}
    total = sum(contrib.values())
    weights: dict[str, float] = {}
    if total > 0:
        for feat, c in contrib.items():
            code = features.FEATURE_REASON[feat]
            weights[code] = weights.get(code, 0.0) + model_share * c / total
    if text and text.get("is_scam_text"):
        weights["SCAM_TEXT"] = weights.get("SCAM_TEXT", 0.0) + (1 - model_share) * float(text["confidence"])
    # A guardrail that fired is always explained to the user.
    if "MULE_FLOOR" in fired:
        weights["MULE_ACCOUNT"] = max(weights.get("MULE_ACCOUNT", 0.0), 0.25)
    if "COLLECT_PROMISES_MONEY" in fired:
        weights["COLLECT_REQUEST"] = max(weights.get("COLLECT_REQUEST", 0.0), 0.25)

    ranked = sorted(((c, w) for c, w in weights.items() if w >= MIN_REASON_WEIGHT), key=lambda cw: -cw[1])[:4]
    return [{"code": c, "label": templates.reason_label(c, language), "weight": round(w, 2)} for c, w in ranked]


def check_payment(req: CheckPaymentRequest) -> CheckPaymentResponse:
    t0 = time.perf_counter()
    ctx = req.context

    raw = features.build(req.user_id, req.payee_vpa, req.amount, req.txn_type,
                         ctx.on_active_call, ctx.local_time, ctx.time_to_confirm_ms).to_dict()

    # 1. ML model
    p_scam, contrib = model.score_with_contributions(raw)
    model_score = model.risk_score(p_scam)  # calibrated: tuned cut points land on 40 / 70

    # 2. LLM reads the free text when there is text, or when the model is unsure
    has_text = bool((req.note or "").strip() or (req.shared_message or "").strip())
    text = None
    final = float(model_score)
    model_share = 1.0
    if has_text or LLM_BAND[0] <= model_score <= LLM_BAND[1]:
        text = llm.classify_text(req.note, req.shared_message, req.payee_name)
        text_score = text["confidence"] * 100 if text["is_scam_text"] else 0.0
        final = MODEL_WEIGHT * model_score + LLM_WEIGHT * text_score
        model_share = MODEL_WEIGHT

    # 3. guardrails (can only raise)
    final, fired = guardrails.apply(final, mule_flag=raw["mule_flag"], txn_type=req.txn_type,
                                    note=req.note, shared_message=req.shared_message,
                                    llm_flags=(text or {}).get("red_flags"))
    risk_score = int(max(0, min(100, round(final))))
    decision = model.decide(risk_score)

    # scam type: the LLM's reading of the text wins; otherwise infer from behaviour
    if text and text["is_scam_text"] and text["scam_type"] not in ("none",):
        scam_type = text["scam_type"]
    elif decision == "pass":
        scam_type = "none"
    else:
        scam_type = _infer_scam_type(raw, contrib)

    reasons = _reasons(contrib, text, model_share, fired, req.language)

    # 4. intervention text + voice
    warning = None
    warning_source = None
    if decision != "pass":
        w = llm.write_warning(scam_type, [r["code"] for r in reasons], req.language, req.amount,
                              req.payee_name, hard_stop=decision == "hard_stop")
        warning_source = w["source"]
        warning = {
            "title": w["title"],
            "message": w["message"],
            "language": req.language,
            "audio_url": tts.audio_url(f"{w['title']}. {w['message']}", req.language),
        }

    # "llm_used" = Claude's output (live or replayed from cache) shaped this response.
    llm_used = bool((text and text.get("source") in ("llm", "cache")) or warning_source in ("llm", "cache"))
    cooloff = config.COOLOFF_SECONDS if decision == "hard_stop" else 0
    txn_id = ids.txn_id()
    latency_ms = int((time.perf_counter() - t0) * 1000)

    # 5. log everything. shared_message is stored only with the user's consent (see PRIVACY.md).
    consent = db.one("SELECT consent FROM users WHERE user_id = ?", (req.user_id,))
    stored_message = req.shared_message if (consent and consent["consent"]) else None
    row = {
        "txn_id": txn_id, "user_id": req.user_id, "payee_vpa": req.payee_vpa, "payee_name": req.payee_name,
        "amount": req.amount, "txn_type": req.txn_type, "note": req.note, "shared_message": stored_message,
        "on_active_call": int(ctx.on_active_call), "local_time": ctx.local_time or now_iso(),
        "time_to_confirm_ms": ctx.time_to_confirm_ms, "language": req.language,
        "features_json": db.dumps(raw), "model_score": model_score,
        "llm_json": db.dumps(text) if text else None, "risk_score": risk_score, "decision": decision,
        "scam_type": scam_type, "reasons_json": db.dumps(reasons),
        "warning_json": db.dumps(warning) if warning else None, "guardrails_json": db.dumps(fired),
        "cooloff_seconds": cooloff, "llm_used": int(llm_used), "latency_ms": latency_ms, "created_at": now_iso(),
    }
    db.execute(f"INSERT INTO checks ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})", tuple(row.values()))

    if risk_score >= mule.VICTIM_SCORE:
        mule.recompute(req.payee_vpa)

    return CheckPaymentResponse(
        txn_id=txn_id, risk_score=risk_score, decision=decision, scam_type=scam_type, reasons=reasons,
        warning=warning, cooloff_seconds=cooloff, llm_used=llm_used, latency_ms=latency_ms,
    )
