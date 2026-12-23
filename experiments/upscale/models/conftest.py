import json
import sys
from pathlib import Path

import pytest

# The export modules live beside tests/, not in an installed package.
MODELS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(MODELS_DIR))


@pytest.fixture()
def manifest() -> dict:
    return json.loads((MODELS_DIR / "manifest.json").read_text(encoding="utf-8"))
