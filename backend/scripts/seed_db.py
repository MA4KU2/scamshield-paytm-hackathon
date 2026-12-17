"""Reset and seed the SQLite DB: demo users, payment history, reported mule accounts.

Usage: python scripts/seed_db.py
Deterministic (fixed seed) so the demo scenarios give the same decision every time.
"""
from __future__ import annotations

import random
import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config, db  # noqa: E402
from app.demo_data import (  # noqa: E402
    ARREST_VPA, DEMO_USER, EXTRA_MULE_VPA, FAKE_CARE_MULE_VPA, KIRANA_VPA, KYC_COLLECT_VPA,
)
from app.engine import mule  # noqa: E402
from app.timeutil import now_ist  # noqa: E402

DEMO_USERS = [(DEMO_USER, "Sunita (demo)"), ("u_demo_2", "Ramesh (demo)"), ("u_demo_3", "Priya (demo)")]
REPORTERS = [f"u_seed_{i:02d}" for i in range(1, 21)]

KNOWN_PAYEES = [  # (vpa, name, typical amount, payments in the last 90 days)
    (KIRANA_VPA, "Sharma Kirana Store", 350, 24),
    ("gokuldairy@okhdfc", "Gokul Dairy", 600, 12),
    ("adani.electricity@okicici", "Adani Electricity", 1450, 3),
    ("jio.recharge@paytm", "Jio Recharge", 299, 3),
    ("autostand.raju@ybl", "Raju Auto", 120, 10),
]

# (vpa, display name, number of distinct reporters). >= 3 reports in 30 days => mule.
REPORTED = [
    (FAKE_CARE_MULE_VPA, "Customer Care Helpdesk", 9),
    (ARREST_VPA, "CBI Verification Cell", 6),
    (EXTRA_MULE_VPA, "Lucky Draw Winner", 4),
    ("cheapflights.deals@axl", "Cheap Flight Deals", 1),   # reported once: not a mule
]


def main() -> None:
    rng = random.Random(7)
    for suffix in ("", "-wal", "-shm"):
        p = Path(str(config.DB_PATH) + suffix)
        if p.exists():
            p.unlink()
    db.init_db()
    now = now_ist()

    with db.tx() as conn:
        for uid, name in DEMO_USERS:
            conn.execute("INSERT INTO users (user_id, name, consent, created_at) VALUES (?, ?, 1, ?)",
                         (uid, name, now.isoformat()))
        for uid in REPORTERS:
            conn.execute("INSERT INTO users (user_id, name, consent, created_at) VALUES (?, ?, 0, ?)",
                         (uid, "seed reporter", now.isoformat()))

        for uid, _ in DEMO_USERS:
            for vpa, name, typical, count in KNOWN_PAYEES:
                conn.execute("INSERT OR IGNORE INTO payees (vpa, name) VALUES (?, ?)", (vpa, name))
                for _ in range(count):
                    amount = round(max(10.0, rng.gauss(typical, typical * 0.3)), 2)
                    ts = now - timedelta(days=rng.randint(1, 90), minutes=rng.randint(0, 1440))
                    conn.execute(
                        "INSERT INTO payment_history (user_id, payee_vpa, amount, ts) VALUES (?, ?, ?, ?)",
                        (uid, vpa, amount, ts.isoformat()),
                    )

        conn.execute("INSERT OR IGNORE INTO payees (vpa, name) VALUES (?, ?)", (KYC_COLLECT_VPA, "KYC Support Desk"))
        for vpa, name, n_reports in REPORTED:
            conn.execute("INSERT OR IGNORE INTO payees (vpa, name) VALUES (?, ?)", (vpa, name))
            for reporter in REPORTERS[:n_reports]:
                ts = now - timedelta(days=rng.randint(0, 20), hours=rng.randint(0, 23))
                conn.execute("INSERT INTO reports (payee_vpa, reporter_id, ts) VALUES (?, ?, ?)",
                             (vpa, reporter, ts.isoformat()))

    for vpa, _, _ in REPORTED:
        mule.recompute(vpa)

    flagged = db.all_rows("SELECT vpa, mule_reason FROM payees WHERE mule_flag = 1")
    print(f"seeded {config.DB_PATH.relative_to(config.BACKEND_DIR) if config.DB_PATH.is_relative_to(config.BACKEND_DIR) else config.DB_PATH}")
    print(f"  users: {len(DEMO_USERS)} demo + {len(REPORTERS)} reporters")
    print(f"  mule accounts: {', '.join(r['vpa'] for r in flagged)}")


if __name__ == "__main__":
    main()
