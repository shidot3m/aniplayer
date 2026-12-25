import sys
from pathlib import Path

STAND = Path(__file__).resolve().parent
if str(STAND) not in sys.path:
    sys.path.insert(0, str(STAND))
