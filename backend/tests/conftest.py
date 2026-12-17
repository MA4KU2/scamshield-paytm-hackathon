"""Tests run fully offline against a throwaway DB: LLM forced onto fallbacks, no TTS calls."""
import os
import sys
import tempfile
from pathlib import Path

_TMP = tempfile.mkdtemp(prefix="scamshield-test-")
os.environ["DB_PATH"] = str(Path(_TMP) / "test.db")
os.environ["CACHE_DIR"] = str(Path(_TMP) / "cache")
os.environ["LLM_DISABLED"] = "true"
os.environ["TTS_ENABLED"] = "false"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from scripts import seed_db  # noqa: E402


@pytest.fixture(scope="session")
def client():
    seed_db.main()
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def fresh_db(client):
    seed_db.main()
    return client
