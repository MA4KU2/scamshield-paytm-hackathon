"""Train the scam-risk classifier, tune decision thresholds, write honest metrics.

  80/20 stratified train/test split (test set is never touched until the end).
  The training part is split again 75/25 into fit/validation; thresholds are tuned on validation:
    warn      = lowest p_scam whose false-positive rate is <= 3%   -> risk_score 40
    hard_stop = lowest p_scam whose false-positive rate is <= 1%   -> risk_score 70
  (see app/engine/calibration.py: the contract's 40/70 bands ARE the tuned operating points)
  Metrics on the held-out test set -> ml/artifacts/metrics.json (served by GET /metrics).

Usage: python ml/train.py   (generates the dataset first if it is missing)
"""
from __future__ import annotations

import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import confusion_matrix, roc_auc_score
from sklearn.model_selection import train_test_split

ML_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ML_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.engine.calibration import HARD_STOP_SCORE, WARN_SCORE, decide, to_score  # noqa: E402
from app.engine.features import FEATURE_ORDER, vectorize  # noqa: E402

SEED = 42
DATA = ML_DIR / "data" / "transactions.csv"
ART = ML_DIR / "artifacts"
WARN_MAX_FPR = 0.03
HARD_STOP_MAX_FPR = 0.01


def load() -> tuple[np.ndarray, np.ndarray, list[str]]:
    if not DATA.exists():
        import generate_data  # noqa: PLC0415  (same folder)
        generate_data.main()
    with DATA.open() as fh:
        rows = list(csv.DictReader(fh))
    X = np.asarray([vectorize(r) for r in rows])
    y = np.asarray([int(r["label"]) for r in rows])
    return X, y, [r["archetype"] for r in rows]


def tune(p_val: np.ndarray, y: np.ndarray) -> dict:
    """Probability cut points on the VALIDATION set:
    p_warn      = lowest p with  P(legit p >= p_warn) <= 3%
    p_hard_stop = lowest p with  P(legit p >  p_hard) <= 1%"""
    legit = np.sort(p_val[y == 0])
    cands = np.unique(p_val)
    p_warn = next(float(c) for c in cands if (legit >= c).mean() <= WARN_MAX_FPR)
    p_hard = next(float(c) for c in cands if c >= p_warn and (legit > c).mean() <= HARD_STOP_MAX_FPR)
    return {"warn": WARN_SCORE, "hard_stop": HARD_STOP_SCORE,
            "p_warn": round(p_warn, 6), "p_hard_stop": round(p_hard, 6)}


def scores(p: np.ndarray, th: dict) -> np.ndarray:
    return np.array([to_score(v, th["p_warn"], th["p_hard_stop"]) for v in p])


def evaluate(s: np.ndarray, y: np.ndarray) -> dict:
    d = np.array([decide(int(v)) for v in s])
    flagged = d != "pass"
    hard = d == "hard_stop"
    tp = int((flagged & (y == 1)).sum())
    fp = int((flagged & (y == 0)).sum())
    return {
        "catch_rate": round(tp / max(1, (y == 1).sum()), 3),
        "false_positive_rate": round(fp / max(1, (y == 0).sum()), 4),
        "precision": round(tp / max(1, tp + fp), 3),
        "hard_stop_catch_rate": round(int((hard & (y == 1)).sum()) / max(1, (y == 1).sum()), 3),
        "hard_stop_false_positive_rate": round(int((hard & (y == 0)).sum()) / max(1, (y == 0).sum()), 4),
    }


def main() -> None:
    X, y, arch = load()
    idx = np.arange(len(y))
    tr_idx, te_idx = train_test_split(idx, test_size=0.2, stratify=y, random_state=SEED)
    fit_idx, val_idx = train_test_split(tr_idx, test_size=0.25, stratify=y[tr_idx], random_state=SEED)

    clf = HistGradientBoostingClassifier(
        max_iter=300, learning_rate=0.06, max_leaf_nodes=24, l2_regularization=1.0,
        early_stopping=True, validation_fraction=0.15, random_state=SEED,
    )
    clf.fit(X[fit_idx], y[fit_idx])

    th = tune(clf.predict_proba(X[val_idx])[:, 1], y[val_idx])

    p_test = clf.predict_proba(X[te_idx])[:, 1]
    s_test = scores(p_test, th)
    y_test = y[te_idx]
    m = evaluate(s_test, y_test)

    pred = np.array([{"pass": 0, "warn": 1, "hard_stop": 2}[decide(int(v))] for v in s_test])
    print("\nConfusion matrix on held-out TEST set (rows = truth, cols = decision)")
    print(f"{'':>8} {'pass':>7} {'warn':>7} {'hard_stop':>10}")
    for lab, name in ((0, "legit"), (1, "scam")):
        counts = [int(((y_test == lab) & (pred == d)).sum()) for d in (0, 1, 2)]
        print(f"{name:>8} {counts[0]:>7} {counts[1]:>7} {counts[2]:>10}")
    cm = confusion_matrix(y_test, (pred > 0).astype(int))
    print(f"\nbinary (flagged = warn or hard_stop): TN={cm[0,0]} FP={cm[0,1]} FN={cm[1,0]} TP={cm[1,1]}")

    per_arch = {}
    te_arch = np.asarray(arch)[te_idx]
    for a in sorted(set(te_arch)):
        mask = te_arch == a
        per_arch[str(a)] = {"n": int(mask.sum()), "flagged_rate": round(float((pred[mask] > 0).mean()), 3)}

    metrics = {
        "test_set_size": int(len(te_idx)),
        **m,
        "roc_auc": round(float(roc_auc_score(y_test, p_test)), 4),
        "thresholds": th,
        "per_archetype_flag_rate": per_arch,
        "scope": "ML model only (behavioural features); LLM text reading and guardrails come on top at runtime",
        "data": "synthetic (ml/generate_data.py, seed 42)",
        "model": "HistGradientBoostingClassifier",
        "features": FEATURE_ORDER,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    ART.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, ART / "model.joblib")
    (ART / "thresholds.json").write_text(json.dumps(th, indent=2) + "\n")
    (ART / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")

    print(f"\nthresholds tuned on validation: p_warn={th['p_warn']:.4f} -> score {th['warn']}, "
          f"p_hard_stop={th['p_hard_stop']:.4f} -> score {th['hard_stop']}")
    print(f"test: catch_rate={m['catch_rate']}  false_positive_rate={m['false_positive_rate']}  "
          f"precision={m['precision']}  roc_auc={metrics['roc_auc']}")
    print(f"      hard_stop catch={m['hard_stop_catch_rate']}  hard_stop FPR={m['hard_stop_false_positive_rate']}")
    print("per archetype flag rate:", {k: v["flagged_rate"] for k, v in per_arch.items()})
    print(f"artifacts -> {ART.relative_to(BACKEND_DIR)}/")


if __name__ == "__main__":
    main()
