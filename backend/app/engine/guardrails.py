"""Hard safety rules layered on top of the AI score. They can only RAISE the score.

Deliberately few: the ML model and the LLM do the actual risk assessment.
"""
from __future__ import annotations

import re

MULE_FLOOR = 75
COLLECT_RECEIVE_FLOOR = 80

# Text that tells the user they will GET money (refund, cashback, prize...) by approving.
# On a collect request that is always false: approving a collect request sends money out.
_RECEIVE_PATTERNS = re.compile(
    r"(\brefund|\bcash\s*back|\bcashback|\bprize|\blottery|\breward|\bto\s+receive\b|\breceive\b|"
    r"\bget\s+(your\s+)?money|\bcredit(ed)?\s+to\s+your|\bwin(ner|ning)?\b|"
    r"मिलेगा|मिलेंगे|प्राप्त|रिफंड|कैशबैक|इनाम|लॉटरी|"           # Hindi
    r"मिळेल|मिळतील|परतावा|बक्षीस|रिफंड|कॅशबॅक)",                     # Marathi
    re.IGNORECASE,
)


def text_promises_money(*texts: str | None) -> bool:
    return any(t and _RECEIVE_PATTERNS.search(t) for t in texts)


def apply(score: float, *, mule_flag: bool, txn_type: str, note: str | None,
          shared_message: str | None, llm_flags: list[str] | None = None) -> tuple[float, list[str]]:
    fired: list[str] = []
    if mule_flag and score < MULE_FLOOR:
        score = MULE_FLOOR
        fired.append("MULE_FLOOR")
    elif mule_flag:
        fired.append("MULE_FLOOR")

    promises = text_promises_money(note, shared_message) or any(
        "receive" in f.lower() or "refund" in f.lower() for f in (llm_flags or [])
    )
    if txn_type == "collect" and promises:
        score = max(score, COLLECT_RECEIVE_FLOOR)
        fired.append("COLLECT_PROMISES_MONEY")
    return score, fired
