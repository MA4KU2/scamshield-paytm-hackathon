"""SQLite schema and helpers. One short-lived connection per call keeps it thread-safe."""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from typing import Any, Iterator

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    user_id     TEXT PRIMARY KEY,
    name        TEXT,
    consent     INTEGER NOT NULL DEFAULT 0,   -- consent to store shared_message text (DPDP)
    created_at  TEXT NOT NULL
);

-- Completed payments: the source of "have I paid this VPA before" and the user's median amount.
CREATE TABLE IF NOT EXISTS payment_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT NOT NULL,
    payee_vpa   TEXT NOT NULL,
    amount      REAL NOT NULL,
    ts          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_hist_user ON payment_history(user_id, payee_vpa);

CREATE TABLE IF NOT EXISTS payees (
    vpa             TEXT PRIMARY KEY,
    name            TEXT,
    mule_flag       INTEGER NOT NULL DEFAULT 0,
    mule_reason     TEXT,
    flagged_at      TEXT
);

-- Scam reports; one row per (payee, reporter) so a single user cannot inflate the count.
CREATE TABLE IF NOT EXISTS reports (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    payee_vpa       TEXT NOT NULL,
    reporter_id     TEXT NOT NULL,
    txn_id          TEXT,
    ts              TEXT NOT NULL,
    UNIQUE (payee_vpa, reporter_id)
);

CREATE TABLE IF NOT EXISTS checks (
    txn_id          TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL,
    payee_vpa       TEXT NOT NULL,
    payee_name      TEXT,
    amount          REAL NOT NULL,
    txn_type        TEXT NOT NULL,
    note            TEXT,
    shared_message  TEXT,          -- NULL unless the user consented
    on_active_call  INTEGER NOT NULL,
    local_time      TEXT NOT NULL,
    time_to_confirm_ms INTEGER,
    language        TEXT NOT NULL,
    features_json   TEXT NOT NULL,
    model_score     INTEGER NOT NULL,
    llm_json        TEXT,
    risk_score      INTEGER NOT NULL,
    decision        TEXT NOT NULL,
    scam_type       TEXT NOT NULL,
    reasons_json    TEXT NOT NULL,
    warning_json    TEXT,
    guardrails_json TEXT NOT NULL,
    cooloff_seconds INTEGER NOT NULL,
    llm_used        INTEGER NOT NULL,
    latency_ms      INTEGER NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_checks_payee ON checks(payee_vpa, created_at);

CREATE TABLE IF NOT EXISTS actions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    txn_id      TEXT NOT NULL,
    action      TEXT NOT NULL,
    ts          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feedback (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    txn_id      TEXT NOT NULL,
    outcome     TEXT NOT NULL,
    ts          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS complaints (
    complaint_id     TEXT PRIMARY KEY,
    txn_id           TEXT NOT NULL,
    user_id          TEXT NOT NULL,
    victim_statement TEXT NOT NULL,
    language         TEXT NOT NULL,
    status           TEXT NOT NULL,
    draft_text       TEXT NOT NULL,
    evidence_json    TEXT NOT NULL,
    next_steps_json  TEXT NOT NULL,
    created_at       TEXT NOT NULL
);
"""


def connect() -> sqlite3.Connection:
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(config.DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


@contextmanager
def tx() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with tx() as conn:
        conn.executescript(SCHEMA)


def one(sql: str, params: tuple = ()) -> sqlite3.Row | None:
    with tx() as conn:
        return conn.execute(sql, params).fetchone()


def all_rows(sql: str, params: tuple = ()) -> list[sqlite3.Row]:
    with tx() as conn:
        return conn.execute(sql, params).fetchall()


def execute(sql: str, params: tuple = ()) -> None:
    with tx() as conn:
        conn.execute(sql, params)


def dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
