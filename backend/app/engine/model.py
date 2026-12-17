"""Loads the trained classifier and its tuned thresholds from ml/artifacts/."""
from __future__ import annotations

import json
import math
import threading
from functools import lru_cache

import joblib
import numpy as np

from .. import config
from .calibration import decide as _decide, to_score
from .features import FEATURE_ORDER, SAFE_VALUES, vectorize

_lock = threading.Lock()
_model = None
DEFAULT_THRESHOLDS = {"warn": 40, "hard_stop": 70}


def _load():
    global _model
    with _lock:
        if _model is None:
            path = config.ARTIFACTS_DIR / "model.joblib"
            if path.exists():
                _model = joblib.load(path)
    return _model


def warm_up() -> None:
    if _load() is not None:
        from .features import RawFeatures  # noqa: F401  (import cost paid here, not per request)
        score_with_contributions({"is_new_payee": 0, "is_collect_request": 0, "amount_ratio": 1,
                                  "payee_report_count": 0, "mule_flag": 0, "on_active_call": 0,
                                  "is_odd_hour": 0, "time_to_confirm_ms": 15000})


def is_loaded() -> bool:
    return _load() is not None


@lru_cache(maxsize=1)
def thresholds() -> dict:
    path = config.ARTIFACTS_DIR / "thresholds.json"
    if path.exists():
        data = json.loads(path.read_text())
        return {"warn": int(data["warn"]), "hard_stop": int(data["hard_stop"])}
    return dict(DEFAULT_THRESHOLDS)


@lru_cache(maxsize=1)
def prob_cutpoints() -> tuple[float, float]:
    """Tuned p_scam cut points that map to the warn / hard_stop scores (see calibration.py)."""
    path = config.ARTIFACTS_DIR / "thresholds.json"
    if path.exists():
        data = json.loads(path.read_text())
        if "p_warn" in data:
            return float(data["p_warn"]), float(data["p_hard_stop"])
    return 0.40, 0.70  # identity mapping if untuned


@lru_cache(maxsize=1)
def training_metrics() -> dict:
    path = config.ARTIFACTS_DIR / "metrics.json"
    return json.loads(path.read_text()) if path.exists() else {}


def _shapley_plan(n: int):
    """Coalition masks and, per feature, the (with, without, weight) index triples for exact
    Shapley values. 8 features -> 256 coalitions, predicted in a single batch."""
    masks = np.array([[(m >> i) & 1 for i in range(n)] for m in range(1 << n)], dtype=bool)
    fact = [math.factorial(k) for k in range(n + 1)]
    plan = []
    for i in range(n):
        without = [m for m in range(1 << n) if not (m >> i) & 1]
        with_ = [m | (1 << i) for m in without]
        sizes = [bin(m).count("1") for m in without]
        weights = [fact[s] * fact[n - s - 1] / fact[n] for s in sizes]
        plan.append((np.array(with_), np.array(without), np.array(weights)))
    return masks, plan


_MASKS, _PLAN = _shapley_plan(len(FEATURE_ORDER))
_SAFE = np.array([SAFE_VALUES[n] for n in FEATURE_ORDER])


def score_with_contributions(raw: dict) -> tuple[float, dict[str, float]]:
    """Return p_scam and each feature's exact Shapley value (in probability units) against a
    'nothing suspicious' baseline transaction. Positive = pushed the risk up."""
    model = _load()
    if model is None:
        raise RuntimeError("Model not trained. Run: python ml/train.py")
    x = np.asarray(vectorize(raw))
    rows = np.where(_MASKS, x, _SAFE)
    probs = model.predict_proba(rows)[:, 1]
    p = float(probs[-1])  # last mask = all features present = x
    contrib = {}
    for name, (w_idx, wo_idx, weights) in zip(FEATURE_ORDER, _PLAN):
        contrib[name] = float(np.dot(weights, probs[w_idx] - probs[wo_idx]))
    return p, contrib


def risk_score(p: float) -> int:
    p_warn, p_hard = prob_cutpoints()
    return to_score(p, p_warn, p_hard)


def decide(score: int) -> str:
    t = thresholds()
    return _decide(score, t["warn"], t["hard_stop"])
