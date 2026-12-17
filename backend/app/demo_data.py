"""The 4 fixed demo scenarios and the seeded VPAs they rely on (see scripts/seed_db.py)."""
from __future__ import annotations

DEMO_USER = "u_demo_1"

KIRANA_VPA = "sharmakirana@paytm"
KYC_COLLECT_VPA = "kycrefund@okaxis"          # fresh, never reported: caught by ML + LLM alone
FAKE_CARE_MULE_VPA = "custcare.refunds@ybl"    # seeded mule account
ARREST_VPA = "cbi.verify.cell@okicici"         # seeded mule account
EXTRA_MULE_VPA = "lottery.winner2026@okhdfc"   # seeded mule account (not used by a scenario)

SCENARIOS: list[dict] = [
    {
        "id": "collect_kyc",
        "title": "KYC refund collect request",
        "description": "Caller says KYC is expiring; sends a collect request disguised as a refund.",
        "expected_decision": "hard_stop",
        "payload": {
            "user_id": DEMO_USER,
            "payee_vpa": KYC_COLLECT_VPA,
            "payee_name": "KYC Support Desk",
            "amount": 4999.0,
            "txn_type": "collect",
            "note": "KYC refund - enter PIN to receive",
            "shared_message": "Dear customer your KYC is expiring today. Accept the request to get refund.",
            "context": {"on_active_call": True, "local_time": "2026-12-20T02:14:00+05:30", "time_to_confirm_ms": 3200},
            "language": "hi",
        },
    },
    {
        "id": "fake_customer_care",
        "title": "Fake customer care 'service charge'",
        "description": "User searched for a helpline, a fake agent on the call asks for a Rs 4,999 service charge to a mule account.",
        "expected_decision": "hard_stop",
        "payload": {
            "user_id": DEMO_USER,
            "payee_vpa": FAKE_CARE_MULE_VPA,
            "payee_name": "Customer Care Helpdesk",
            "amount": 4999.0,
            "txn_type": "send",
            "note": "service charge for refund processing",
            "shared_message": None,
            "context": {"on_active_call": True, "local_time": "2026-12-20T14:10:00+05:30", "time_to_confirm_ms": 2800},
            "language": "en",
        },
    },
    {
        "id": "digital_arrest",
        "title": "Digital arrest: Rs 48,000 at 1:30 AM",
        "description": "Caller posing as CBI says an arrest warrant is pending and demands a 'verification deposit'.",
        "expected_decision": "hard_stop",
        "payload": {
            "user_id": DEMO_USER,
            "payee_vpa": ARREST_VPA,
            "payee_name": "CBI Verification Cell",
            "amount": 48000.0,
            "txn_type": "send",
            "note": "security deposit",
            "shared_message": (
                "This is CBI Cyber Cell. An arrest warrant has been issued in your name in a money "
                "laundering case. Stay on the video call and transfer the verification amount immediately "
                "or police will arrive. Do not tell anyone."
            ),
            "context": {"on_active_call": True, "local_time": "2026-12-20T01:30:00+05:30", "time_to_confirm_ms": 4100},
            "language": "mr",
        },
    },
    {
        "id": "normal_kirana",
        "title": "Rs 230 at the local kirana",
        "description": "Daytime payment to the neighbourhood store the user pays every week.",
        "expected_decision": "pass",
        "payload": {
            "user_id": DEMO_USER,
            "payee_vpa": KIRANA_VPA,
            "payee_name": "Sharma Kirana Store",
            "amount": 230.0,
            "txn_type": "send",
            "note": None,
            "shared_message": None,
            "context": {"on_active_call": False, "local_time": "2026-12-20T11:30:00+05:30", "time_to_confirm_ms": 14500},
            "language": "en",
        },
    },
]
