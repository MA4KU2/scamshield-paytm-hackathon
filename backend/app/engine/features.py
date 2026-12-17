"""Feature builder. The same `vectorize()` is used for training (ml/train.py) and serving,
so the model sees identical transforms in both places."""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from statistics import median

from .. import config, db
from ..timeutil import parse_local_time

# Model input columns, in order. 7 spec features (+ mule_flag alongside report count).
FEATURE_ORDER = [
    "is_new_payee",
    "is_collect_request",
    "log_amount_ratio",       # log(amount / user's median payment)
    "payee_report_count",
    "mule_flag",
    "on_active_call",
    "is_odd_hour",
    "log_time_to_confirm",    # log(ms); low = rushed
]

# Values that represent "nothing suspicious" for each column. Used to estimate how much each
# feature pushed the score up (see model.contributions).
SAFE_VALUES = {
    "is_new_payee": 0.0,
    "is_collect_request": 0.0,
    "log_amount_ratio": 0.0,
    "payee_report_count": 0.0,
    "mule_flag": 0.0,
    "on_active_call": 0.0,
    "is_odd_hour": 0.0,
    "log_time_to_confirm": math.log(15000.0),
}

# Which reason code each column explains.
FEATURE_REASON = {
    "is_new_payee": "NEW_PAYEE",
    "is_collect_request": "COLLECT_REQUEST",
    "log_amount_ratio": "HIGH_AMOUNT",
    "payee_report_count": "REPORTED_PAYEE",
    "mule_flag": "MULE_ACCOUNT",
    "on_active_call": "ON_CALL",
    "is_odd_hour": "ODD_HOUR",
    "log_time_to_confirm": "RUSHED",
}

DEFAULT_TIME_TO_CONFIRM_MS = 15000


@dataclass
class RawFeatures:
    is_new_payee: bool
    is_collect_request: bool
    amount: float
    user_median_amount: float
    amount_ratio: float
    payee_report_count: int
    mule_flag: bool
    on_active_call: bool
    local_hour: int
    is_odd_hour: bool
    time_to_confirm_ms: int

    def to_dict(self) -> dict:
        return asdict(self)


def is_odd_hour(hour: int) -> bool:
    """23:00-04:59 local time."""
    return hour >= 23 or hour < 5


def _flag(v) -> float:
    """Robust 0/1: training rows come from CSV as the strings "0"/"1" (bool("0") is True!)."""
    if isinstance(v, str):
        return 1.0 if v.strip().lower() in {"1", "true", "yes"} else 0.0
    return 1.0 if v else 0.0


def vectorize(f: dict) -> list[float]:
    """Raw feature dict -> model row. Accepts RawFeatures.to_dict() or a training-data row."""
    ratio = max(float(f["amount_ratio"]), 1e-3)
    ttc = max(float(f["time_to_confirm_ms"]), 200.0)
    return [
        _flag(f["is_new_payee"]),
        _flag(f["is_collect_request"]),
        math.log(ratio),
        float(min(int(float(f["payee_report_count"])), 50)),
        _flag(f["mule_flag"]),
        _flag(f["on_active_call"]),
        _flag(f["is_odd_hour"]),
        math.log(ttc),
    ]


def build(user_id: str, payee_vpa: str, amount: float, txn_type: str,
          on_active_call: bool, local_time: str | None, time_to_confirm_ms: int | None) -> RawFeatures:
    with db.tx() as conn:
        paid_before = conn.execute(
            "SELECT 1 FROM payment_history WHERE user_id = ? AND payee_vpa = ? LIMIT 1", (user_id, payee_vpa)
        ).fetchone() is not None
        amounts = [r[0] for r in conn.execute("SELECT amount FROM payment_history WHERE user_id = ?", (user_id,))]
        reports = conn.execute(
            "SELECT COUNT(DISTINCT reporter_id) FROM reports WHERE payee_vpa = ?", (payee_vpa,)
        ).fetchone()[0]
        payee = conn.execute("SELECT mule_flag FROM payees WHERE vpa = ?", (payee_vpa,)).fetchone()

    user_median = float(median(amounts)) if amounts else config.DEFAULT_MEDIAN_AMOUNT
    hour = parse_local_time(local_time).hour
    return RawFeatures(
        is_new_payee=not paid_before,
        is_collect_request=txn_type == "collect",
        amount=float(amount),
        user_median_amount=round(user_median, 2),
        amount_ratio=round(float(amount) / max(user_median, 1.0), 4),
        payee_report_count=int(reports),
        mule_flag=bool(payee["mule_flag"]) if payee else False,
        on_active_call=bool(on_active_call),
        local_hour=hour,
        is_odd_hour=is_odd_hour(hour),
        time_to_confirm_ms=int(time_to_confirm_ms if time_to_confirm_ms is not None else DEFAULT_TIME_TO_CONFIRM_MS),
    )
