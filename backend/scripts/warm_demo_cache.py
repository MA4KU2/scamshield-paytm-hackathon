"""Pre-run all 4 demo scenarios in en / hi / mr so the venue demo works with Wi-Fi OFF.

Caches every LLM output (text verdict + warning) under cache/llm/ and generates the voice
MP3s under app/static/audio/. Runs against a throwaway copy of the DB so the live
/metrics counters stay clean.

Usage: python scripts/warm_demo_cache.py      (needs internet + GROQ_API_KEY and/or OPENROUTER_API_KEY)
"""
from __future__ import annotations

import copy
import os
import sys
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
_tmp = tempfile.TemporaryDirectory()
os.environ["DB_PATH"] = str(Path(_tmp.name) / "warm.db")  # must be set before importing app.config

from fastapi.testclient import TestClient  # noqa: E402

from app import config  # noqa: E402
from app.demo_data import SCENARIOS  # noqa: E402
from app.engine import llm  # noqa: E402
from app.main import app  # noqa: E402
from scripts import seed_db  # noqa: E402


def main() -> int:
    seed_db.main()
    live = llm.is_available()
    providers = [f"{p}:{llm.model_name(p)}" for p in llm.configured_providers()]
    print(f"\nLLM: {'ON ' + ', '.join(providers) if live else 'OFF: no GROQ_API_KEY / OPENROUTER_API_KEY (or LLM_DISABLED); caching templates only'}")
    failures = 0
    with TestClient(app) as client:
        for lang in ("en", "hi", "mr"):
            for sc in SCENARIOS:
                body = copy.deepcopy(sc["payload"])
                body["language"] = lang
                # Run twice: the second run must be a pure cache hit and give the same answer.
                r1 = client.post("/api/v1/check-payment", json=body).json()
                r2 = client.post("/api/v1/check-payment", json=body).json()
                ok = r1["decision"] == r2["decision"] == sc["expected_decision"]
                failures += not ok
                w = r2.get("warning") or {}
                audio = "audio ok" if w.get("audio_url") else ("no audio" if w else "-")
                print(f"  [{'OK' if ok else 'FAIL'}] {lang} {sc['id']:<20} {r2['decision']:<9} score={r2['risk_score']:<3} "
                      f"llm_used={r2['llm_used']!s:<5} {audio}  {r2['latency_ms']}ms")
    n_llm = len(list((config.CACHE_DIR / "llm").glob("*.json"))) if (config.CACHE_DIR / "llm").exists() else 0
    n_mp3 = len(list(config.AUDIO_DIR.glob("*.mp3")))
    print(f"\ncache: {n_llm} LLM entries, {n_mp3} audio files")
    print("ALL SCENARIOS OK" if not failures else f"{failures} SCENARIO(S) FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
