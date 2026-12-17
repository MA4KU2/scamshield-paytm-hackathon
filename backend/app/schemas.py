"""Pydantic models that mirror docs/API_CONTRACT.md (v1, frozen). Do not rename fields."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

TxnType = Literal["send", "collect"]
Language = Literal["en", "hi", "mr"]
Decision = Literal["pass", "warn", "hard_stop"]
ScamType = Literal[
    "collect_request_scam", "fake_customer_care", "kyc_scam", "digital_arrest",
    "impersonation", "none", "unknown",
]
UserAction = Literal["cancelled", "proceeded"]
FeedbackOutcome = Literal["scam", "legit"]
ComplaintStatus = Literal["draft", "submitted_by_user", "in_review", "resolved"]
ReasonCode = Literal[
    "COLLECT_REQUEST", "NEW_PAYEE", "ON_CALL", "HIGH_AMOUNT", "ODD_HOUR",
    "RUSHED", "REPORTED_PAYEE", "MULE_ACCOUNT", "SCAM_TEXT",
]


# ---------- 1. check-payment ----------
class PaymentContext(BaseModel):
    on_active_call: bool = False
    local_time: Optional[str] = None
    time_to_confirm_ms: Optional[int] = Field(default=None, ge=0)


class CheckPaymentRequest(BaseModel):
    user_id: str = Field(min_length=1)
    payee_vpa: str = Field(min_length=3)
    payee_name: Optional[str] = None
    amount: float = Field(gt=0)
    txn_type: TxnType
    note: Optional[str] = None
    shared_message: Optional[str] = None
    context: PaymentContext = Field(default_factory=PaymentContext)
    language: Language = "en"


class Reason(BaseModel):
    code: ReasonCode
    label: str
    weight: float


class Warning(BaseModel):
    title: str
    message: str
    language: Language
    audio_url: Optional[str] = None


class CheckPaymentResponse(BaseModel):
    txn_id: str
    risk_score: int = Field(ge=0, le=100)
    decision: Decision
    scam_type: ScamType
    reasons: list[Reason] = Field(max_length=4)
    warning: Optional[Warning]
    cooloff_seconds: int
    llm_used: bool
    latency_ms: int


# ---------- 2/3. action + feedback ----------
class ActionRequest(BaseModel):
    action: UserAction


class FeedbackRequest(BaseModel):
    txn_id: str
    outcome: FeedbackOutcome


class OkResponse(BaseModel):
    ok: bool = True


# ---------- 4. complaints ----------
class ComplaintRequest(BaseModel):
    txn_id: str
    victim_statement: str = Field(min_length=1)
    language: Language = "en"


class Evidence(BaseModel):
    txn_id: str
    payee_vpa: str
    amount: float
    timestamp: str
    risk_score: int
    scam_type: ScamType
    payee_report_count: int


class ComplaintResponse(BaseModel):
    complaint_id: str
    status: ComplaintStatus
    draft_text: str
    evidence: Evidence
    next_steps: list[str]
    created_at: str


class ComplaintList(BaseModel):
    items: list[ComplaintResponse]


# ---------- 5. metrics ----------
class Thresholds(BaseModel):
    warn: int
    hard_stop: int


class ModelMetrics(BaseModel):
    test_set_size: int
    catch_rate: float
    false_positive_rate: float
    precision: float
    thresholds: Thresholds


class ByDecision(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    pass_: int = Field(alias="pass")
    warn: int
    hard_stop: int


class LiveMetrics(BaseModel):
    total_checks: int
    by_decision: ByDecision
    cancelled_after_warning: int
    proceeded_after_warning: int
    avg_latency_ms: int
    llm_call_rate: float


class MetricsResponse(BaseModel):
    model: ModelMetrics
    live: LiveMetrics
    mule_accounts_flagged: int


# ---------- 6. demo ----------
class DemoScenario(BaseModel):
    id: Literal["collect_kyc", "fake_customer_care", "digital_arrest", "normal_kirana"]
    title: str
    description: str
    expected_decision: Decision
    payload: CheckPaymentRequest


class DemoScenarioList(BaseModel):
    items: list[DemoScenario]


# ---------- 7. health ----------
class HealthResponse(BaseModel):
    ok: bool
    model_loaded: bool
    llm_available: bool
    demo_mode: bool


class ErrorBody(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorBody
