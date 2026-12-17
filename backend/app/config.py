"""Environment-driven configuration. Values come from backend/.env (see .env.example)."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _path(name: str, default: Path) -> Path:
    raw = os.getenv(name)
    p = Path(raw) if raw else default
    return p if p.is_absolute() else (BACKEND_DIR / p)


DEMO_MODE: bool = _bool("DEMO_MODE", True)
# LLM_DISABLED forces every LLM call onto its non-LLM fallback (used by tests and as a kill switch).
LLM_DISABLED: bool = _bool("LLM_DISABLED", False)
ANTHROPIC_API_KEY: str | None = os.getenv("ANTHROPIC_API_KEY") or None
LLM_MODEL: str = os.getenv("LLM_MODEL", "claude-haiku-5-5")
LLM_TIMEOUT_S: float = float(os.getenv("LLM_TIMEOUT_S", "4"))
TTS_ENABLED: bool = _bool("TTS_ENABLED", True)
TTS_TIMEOUT_S: float = float(os.getenv("TTS_TIMEOUT_S", "4"))

DB_PATH: Path = _path("DB_PATH", BACKEND_DIR / "data" / "scamshield.db")
CACHE_DIR: Path = _path("CACHE_DIR", BACKEND_DIR / "cache")
ARTIFACTS_DIR: Path = _path("ARTIFACTS_DIR", BACKEND_DIR / "ml" / "artifacts")
STATIC_DIR: Path = BACKEND_DIR / "app" / "static"
AUDIO_DIR: Path = STATIC_DIR / "audio"

CORS_ORIGINS: list[str] = ["http://localhost:5173"] + [
    o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()
]

COOLOFF_SECONDS: int = int(os.getenv("COOLOFF_SECONDS", "30"))
DEFAULT_MEDIAN_AMOUNT: float = 500.0
