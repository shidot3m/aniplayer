import sys
from pathlib import Path

# The bench modules live beside tests/, not in an installed package.
sys.path.insert(0, str(Path(__file__).resolve().parent))
