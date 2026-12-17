"""Generate a synthetic, labelled UPI transaction dataset (~20,000 rows, ~15% scam).

The data is SYNTHETIC. Distributions are hand-designed from public descriptions of common Indian
UPI scams, with deliberate overlap between legit and scam rows (legit people pay new payees,
pay large rent amounts, pay while on calls; some scams look ordinary), so the model cannot reach
an unrealistic 99.9%.

Usage: python ml/generate_data.py [--n 20000] [--seed 42]
"""
from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

import numpy as np

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.engine.features import is_odd_hour  # noqa: E402

OUT = Path(__file__).resolve().parent / "data" / "transactions.csv"
COLUMNS = ["archetype", "is_new_payee", "is_collect_request", "amount", "user_median_amount", "amount_ratio",
           "payee_report_count", "mule_flag", "on_active_call", "local_hour", "is_odd_hour",
           "time_to_confirm_ms", "label"]

SCAM_MIX = {  # share of scam rows per archetype
    "collect_request_scam": 0.28,
    "fake_customer_care": 0.26,
    "kyc_scam": 0.22,
    "digital_arrest": 0.14,
    "low_signal_scam": 0.10,   # scams that look ordinary: no call, known-ish amounts (keeps recall honest)
}


def _hour(rng, night_prob: float) -> int:
    if rng.random() < night_prob:
        return int(rng.choice([23, 0, 1, 2, 3, 4]))
    # daytime-heavy distribution 6..22
    return int(np.clip(rng.normal(14, 4), 5, 22))


def _row(rng, archetype: str, label: int) -> dict:
    median = float(np.clip(rng.lognormal(np.log(700), 0.6), 80, 15000))
    r = rng.random
    if archetype == "legit":
        new = r() < 0.18
        collect = r() < 0.05                      # merchants / friends do send collect requests
        amount = median * rng.lognormal(0, 0.8)
        reports = int(rng.poisson(0.03))
        mule = r() < 0.002
        call = r() < 0.08
        hour = _hour(rng, 0.06)
        ttc = rng.lognormal(np.log(14000), 0.6)
    elif archetype == "legit_big_new":            # rent, deposits, school fees: new payee + large amount
        new = r() < 0.85
        collect = r() < 0.03
        amount = median * rng.lognormal(np.log(15), 0.7)
        reports = 0
        mule = False
        call = r() < 0.2                          # often on the phone with the landlord
        hour = _hour(rng, 0.05)
        ttc = rng.lognormal(np.log(22000), 0.6)
    elif archetype == "collect_request_scam":
        new = r() < 0.9
        collect = r() < 0.88
        amount = float(rng.choice([999, 1999, 2999, 4999, 7500])) if r() < 0.5 else median * rng.lognormal(np.log(4), 0.7)
        reports = int(rng.poisson(1.2))
        mule = r() < 0.15
        call = r() < 0.55
        hour = _hour(rng, 0.15)
        ttc = rng.lognormal(np.log(7000), 0.6)
    elif archetype == "fake_customer_care":
        new = r() < 0.92
        collect = r() < 0.06
        amount = float(rng.choice([10, 499, 1999, 4999, 9999])) if r() < 0.7 else median * rng.lognormal(np.log(5), 0.6)
        reports = int(rng.poisson(1.5))
        mule = r() < 0.3
        call = r() < 0.85
        hour = _hour(rng, 0.08)
        ttc = rng.lognormal(np.log(5000), 0.6)
    elif archetype == "kyc_scam":
        new = r() < 0.9
        collect = r() < 0.35
        amount = median * rng.lognormal(np.log(3), 0.8)
        reports = int(rng.poisson(0.8))
        mule = r() < 0.15
        call = r() < 0.7
        hour = _hour(rng, 0.1)
        ttc = rng.lognormal(np.log(7000), 0.7)
    elif archetype == "digital_arrest":
        new = r() < 0.85
        collect = r() < 0.03
        amount = median * rng.lognormal(np.log(40), 0.8)
        reports = int(rng.poisson(0.6))
        mule = r() < 0.12
        call = r() < 0.92
        hour = _hour(rng, 0.45)
        ttc = rng.lognormal(np.log(6000), 0.6)
    elif archetype == "low_signal_scam":
        new = r() < 0.6
        collect = r() < 0.2
        amount = median * rng.lognormal(np.log(1.5), 0.8)
        reports = int(rng.poisson(0.4))
        mule = r() < 0.05
        call = r() < 0.25
        hour = _hour(rng, 0.1)
        ttc = rng.lognormal(np.log(11000), 0.6)
    else:
        raise ValueError(archetype)

    amount = float(np.clip(round(amount, 2), 1, 200000))
    return {
        "archetype": archetype,
        "is_new_payee": int(new),
        "is_collect_request": int(collect),
        "amount": amount,
        "user_median_amount": round(median, 2),
        "amount_ratio": round(amount / median, 4),
        "payee_report_count": reports,
        "mule_flag": int(mule),
        "on_active_call": int(call),
        "local_hour": hour,
        "is_odd_hour": int(is_odd_hour(hour)),
        "time_to_confirm_ms": int(np.clip(ttc, 500, 300000)),
        "label": label,
    }


def generate(n: int = 20000, seed: int = 42, scam_rate: float = 0.15) -> list[dict]:
    rng = np.random.default_rng(seed)
    n_scam = int(round(n * scam_rate))
    n_legit = n - n_scam
    rows = []
    n_big_new = int(n_legit * 0.06)
    rows += [_row(rng, "legit_big_new", 0) for _ in range(n_big_new)]
    rows += [_row(rng, "legit", 0) for _ in range(n_legit - n_big_new)]
    names, shares = zip(*SCAM_MIX.items())
    for archetype in rng.choice(names, size=n_scam, p=np.array(shares) / sum(shares)):
        rows.append(_row(rng, str(archetype), 1))
    rng.shuffle(rows)
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=20000)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    rows = generate(args.n, args.seed)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)
    scams = sum(r["label"] for r in rows)
    print(f"wrote {len(rows)} rows ({scams} scam, {scams / len(rows):.1%}) -> {OUT.relative_to(BACKEND_DIR)}")


if __name__ == "__main__":
    main()
