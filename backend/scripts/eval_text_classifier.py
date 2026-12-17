"""Measure the LLM text reader against a labelled set of real-style scam / normal messages.

Input: JSONL, one object per line: {"text": "...", "language": "en|hi|mr", "label": "<scam_type or none>"}
       (see tests/data/scam_texts.sample.jsonl). label "none" = not a scam.
Usage: python scripts/eval_text_classifier.py tests/data/scam_texts.jsonl
Reports, for the LLM and for the keyword fallback: scam-vs-not accuracy, recall, false-positive
rate, and scam_type accuracy on scam rows. Live LLM calls need GROQ_API_KEY / OPENROUTER_API_KEY (and are cached).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.engine import llm  # noqa: E402


def score(rows: list[dict], preds: list[dict]) -> dict:
    tp = fp = tn = fn = type_ok = 0
    for row, p in zip(rows, preds):
        truth = row["label"] != "none"
        if truth and p["is_scam_text"]:
            tp += 1
            type_ok += p["scam_type"] == row["label"]
        elif truth:
            fn += 1
        elif p["is_scam_text"]:
            fp += 1
        else:
            tn += 1
    n = len(rows)
    return {"n": n, "accuracy": round((tp + tn) / max(n, 1), 3), "recall": round(tp / max(tp + fn, 1), 3),
            "false_positive_rate": round(fp / max(fp + tn, 1), 3), "scam_type_accuracy": round(type_ok / max(tp, 1), 3)}


def main(path: str) -> None:
    rows = [json.loads(line) for line in Path(path).read_text().splitlines() if line.strip()]
    fallback = [llm._keyword_verdict(None, r["text"], None) for r in rows]
    print("keyword fallback:", score(rows, fallback))
    if not llm.is_available():
        print("LLM: not available (set GROQ_API_KEY / OPENROUTER_API_KEY); only the fallback was measured")
        return
    preds = [llm.classify_text(None, r["text"], None) for r in rows]
    if any(p["source"] == "keyword_fallback" for p in preds):
        print("warning: some LLM calls failed and fell back; numbers below mix both")
    print("llm (" + ", ".join(llm.model_name(p) for p in llm.configured_providers()) + "):", score(rows, preds))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "tests/data/scam_texts.sample.jsonl")
