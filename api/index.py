import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

if os.environ.get("VERCEL"):
    os.environ.setdefault("DB_PATH", "/tmp/scamshield.db")
    os.environ.setdefault("CACHE_DIR", "/tmp/cache")

from app.main import app  # noqa: E402, F401
