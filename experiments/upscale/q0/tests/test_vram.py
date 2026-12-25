import time
from itertools import cycle

import pytest

from q0bench.vram import VramSampler, parse_nvidia_smi


def test_parse_nvidia_smi_reads_used_and_total_mib():
    text = "8188 MiB, 2048 MiB\n"
    assert parse_nvidia_smi(text) == (2048.0, 8188.0)


def test_parse_nvidia_smi_rejects_unexpected_output():
    with pytest.raises(ValueError):
        parse_nvidia_smi("N/A, 8188 MiB\n")


def test_sampler_tracks_peak_and_baseline_from_injected_command():
    readings = cycle(["8188 MiB, 1200 MiB\n", "8188 MiB, 3400 MiB\n", "8188 MiB, 2900 MiB\n"])
    sampler = VramSampler(runner=lambda: next(readings), interval_s=0.001)
    baseline = sampler.baseline()
    sampler.start()
    time.sleep(0.02)
    sampler.stop()
    result = sampler.result()
    assert baseline == 1200.0
    assert result["total_mib"] == 8188.0
    assert result["peak_mib"] == 3400.0
    assert result["sample_count"] >= 3
