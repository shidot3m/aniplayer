"""Peak VRAM sampling through nvidia-smi while the browser bench runs."""

from __future__ import annotations

import re
import subprocess
import threading
import time
from typing import Any, Callable

QUERY = [
    "nvidia-smi",
    "--query-gpu=memory.total,memory.used",
    "--format=csv,noheader",
]
_PATTERN = re.compile(r"^\s*([0-9.]+)\s*MiB\s*,\s*([0-9.]+)\s*MiB\s*$")


def parse_nvidia_smi(output: str) -> tuple[float, float]:
    """Returns (used_mib, total_mib) from the first GPU line."""
    match = _PATTERN.match(output.splitlines()[0]) if output.strip() else None
    if match is None:
        raise ValueError(f"unexpected nvidia-smi output: {output.strip()!r}")
    return float(match.group(2)), float(match.group(1))


def query_vram() -> str:
    proc = subprocess.run(QUERY, capture_output=True, text=True, check=True)
    return proc.stdout


class VramSampler:
    """Samples GPU memory on a background thread with an injectable reader."""

    def __init__(
        self,
        runner: Callable[[], str] = query_vram,
        interval_s: float = 0.05,
    ) -> None:
        self._runner = runner
        self._interval_s = interval_s
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()
        self._samples: list[float] = []
        self._total_mib = 0.0
        self._baseline_mib = 0.0

    def baseline(self) -> float:
        used, total = parse_nvidia_smi(self._runner())
        self._baseline_mib = used
        self._total_mib = total
        return used

    def _sample_once(self) -> None:
        try:
            used, total = parse_nvidia_smi(self._runner())
        except (OSError, ValueError, subprocess.CalledProcessError):
            return
        with self._lock:
            self._samples.append(used)
            self._total_mib = total

    def start(self) -> None:
        if self._thread is not None:
            return
        self._sample_once()
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def _loop(self) -> None:
        while not self._stop.is_set():
            self._sample_once()
            self._stop.wait(self._interval_s)

    def stop(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None

    def result(self) -> dict[str, Any]:
        with self._lock:
            samples = list(self._samples)
            total = self._total_mib
        peak = max(samples) if samples else self._baseline_mib
        return {
            "baseline_mib": round(self._baseline_mib, 1),
            "peak_mib": round(peak, 1),
            "delta_mib": round(peak - self._baseline_mib, 1),
            "total_mib": round(total, 1),
            "sample_count": len(samples),
            "interval_ms": round(self._interval_s * 1000, 1),
        }
