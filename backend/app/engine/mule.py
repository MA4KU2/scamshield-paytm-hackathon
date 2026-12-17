"""Mule-account detector: one payee, many victims.

A payee is flagged when either
  (a) >= 3 distinct users reported it as a scam in the last 30 days, or
  (b) >= 5 distinct first-time payers sent it payments scored >= 70 in the last 24 hours.
Flags are sticky: in production they would be cleared only by a human review.
"""
from __future__ import annotations

from datetime import timedelta

from .. import db
from ..timeutil import now_ist

REPORT_THRESHOLD = 3
REPORT_WINDOW_DAYS = 30
VICTIM_THRESHOLD = 5
VICTIM_SCORE = 70
VICTIM_WINDOW_HOURS = 24


def report_count(vpa: str) -> int:
    row = db.one("SELECT COUNT(DISTINCT reporter_id) AS n FROM reports WHERE payee_vpa = ?", (vpa,))
    return int(row["n"] or 0)


def recompute(vpa: str) -> bool:
    now = now_ist()
    since_reports = (now - timedelta(days=REPORT_WINDOW_DAYS)).isoformat()
    since_checks = (now - timedelta(hours=VICTIM_WINDOW_HOURS)).isoformat()
    with db.tx() as conn:
        recent_reporters = conn.execute(
            "SELECT COUNT(DISTINCT reporter_id) FROM reports WHERE payee_vpa = ? AND ts >= ?",
            (vpa, since_reports),
        ).fetchone()[0]
        # created_at is server time (IST), so the 24h window is real time, not the client's clock.
        risky_first_timers = conn.execute(
            """
            SELECT COUNT(DISTINCT user_id) FROM checks
            WHERE payee_vpa = ? AND risk_score >= ? AND created_at >= ?
              AND json_extract(features_json, '$.is_new_payee') = 1
            """,
            (vpa, VICTIM_SCORE, since_checks),
        ).fetchone()[0]

        reason = None
        if recent_reporters >= REPORT_THRESHOLD:
            reason = f"{recent_reporters} distinct scam reports in {REPORT_WINDOW_DAYS} days"
        elif risky_first_timers >= VICTIM_THRESHOLD:
            reason = f"{risky_first_timers} first-time payers with high-risk payments in {VICTIM_WINDOW_HOURS}h"
        if reason is None:
            return bool((conn.execute("SELECT mule_flag FROM payees WHERE vpa = ?", (vpa,)).fetchone() or [0])[0])

        conn.execute(
            """
            INSERT INTO payees (vpa, mule_flag, mule_reason, flagged_at) VALUES (?, 1, ?, ?)
            ON CONFLICT(vpa) DO UPDATE SET
                mule_reason = CASE WHEN payees.mule_flag = 1 THEN payees.mule_reason ELSE excluded.mule_reason END,
                flagged_at  = CASE WHEN payees.mule_flag = 1 THEN payees.flagged_at  ELSE excluded.flagged_at  END,
                mule_flag = 1
            """,
            (vpa, reason, now.isoformat()),
        )
    return True
