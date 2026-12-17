"""Check your LLM keys: lists the models each provider offers you and makes one test call.

Usage: python scripts/check_llm.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402
from app.engine import llm  # noqa: E402


def main() -> None:
    print("LLM_PROVIDERS =", config.LLM_PROVIDERS)
    for p in config.LLM_PROVIDERS:
        if p not in llm._OPENAI_COMPATIBLE:
            print(f"- {p}: {'key set' if llm._has_key(p) else 'no key'}")
            continue
        base, key, model = llm._OPENAI_COMPATIBLE[p]
        if not key():
            print(f"- {p}: no key (set {p.upper()}_API_KEY in .env)")
            continue
        r = llm._http_client().get(f"{base}/models", headers={"Authorization": f"Bearer {key()}"}, timeout=10)
        ids = sorted(m["id"] for m in r.json().get("data", [])) if r.status_code == 200 else []
        if p == "openrouter":
            ids = [i for i in ids if i.endswith(":free")]
        ok = model() in ids
        print(f"- {p}: HTTP {r.status_code}; configured model {model()!r} {'is available' if ok else 'NOT FOUND'}")
        if not ok and ids:
            print("    available:", ", ".join(ids[:25]))

    print("\nTest call (classify a KYC scam text):")
    v = llm.classify_text("KYC refund - enter PIN to receive", "Your KYC expires today, accept request", None)
    print("  source:", v.get("source"), "| provider:", llm.last_provider(), "|", {k: v[k] for k in ("is_scam_text", "scam_type", "confidence")})
    w = llm.write_warning("collect_request_scam", ["COLLECT_REQUEST", "ON_CALL"], "hi", 4999, "KYC Desk")
    print("  hi warning:", w["source"], "|", w["title"], "|", w["message"])


if __name__ == "__main__":
    main()
