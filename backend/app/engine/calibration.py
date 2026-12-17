"""Maps the model's p_scam onto the contract's 0-100 risk scale.

The contract fixes the bands (< 40 pass, 40-70 warn, > 70 hard_stop). Training tunes two
probability cut points on validation data (warn: <= 3% false positives, hard_stop: <= 1%).
A monotone piecewise-linear map sends p_warn -> 40 and p_hard_stop -> 70, so the bands
in the contract are exactly the tuned operating points. Ranking is unchanged (monotone).
"""
from __future__ import annotations

WARN_SCORE, HARD_STOP_SCORE = 40, 70


def to_score(p: float, p_warn: float, p_hard: float) -> int:
    p = min(1.0, max(0.0, float(p)))
    if p < p_warn:
        s = WARN_SCORE * p / p_warn
        return min(WARN_SCORE - 1, int(s))            # strictly below the warn band
    if p <= p_hard:
        s = WARN_SCORE + (HARD_STOP_SCORE - WARN_SCORE) * (p - p_warn) / max(p_hard - p_warn, 1e-9)
        return max(WARN_SCORE, min(HARD_STOP_SCORE, int(s)))
    s = HARD_STOP_SCORE + (100 - HARD_STOP_SCORE) * (p - p_hard) / max(1 - p_hard, 1e-9)
    return max(HARD_STOP_SCORE + 1, min(100, round(s)))  # strictly inside the hard_stop band


def decide(score: int, warn: int = WARN_SCORE, hard_stop: int = HARD_STOP_SCORE) -> str:
    if score > hard_stop:
        return "hard_stop"
    if score >= warn:
        return "warn"
    return "pass"
