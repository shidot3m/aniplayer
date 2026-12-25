import pytest

from q0bench.metrics import decide_frame_mode, percentiles, summarize_frames
from q0bench.stages import STAGES


def sample(index: int, gpu_ms: float, wait_ms: float = 0.4) -> dict:
    return {
        "index": index,
        "queue_wait_ms": wait_ms,
        "gpu_total_ms": gpu_ms,
        "wall_ms": gpu_ms + 6.0,
        "stages": {
            name: {"gpu_ms": gpu_ms * weight}
            for name, weight in zip(
                STAGES, (0.02, 0.75, 0.02, 0.20, 0.01), strict=True
            )
        },
    }


def test_percentiles_use_linear_interpolation_like_numpy():
    values = [10.0, 20.0, 30.0, 40.0]
    result = percentiles(values)
    assert result["p50"] == pytest.approx(25.0)
    assert result["p95"] == pytest.approx(38.5)
    assert result["p99"] == pytest.approx(39.7)


def test_percentiles_reject_empty_input():
    with pytest.raises(ValueError):
        percentiles([])


def test_summarize_frames_reports_every_stage_and_totals():
    frames = [sample(i, 20.0 + i) for i in range(20)]
    summary = summarize_frames(frames, STAGES)
    assert set(summary["stages"]) == set(STAGES)
    assert summary["count"] == 20
    assert summary["gpu_total_ms"]["p50"] == pytest.approx(percentiles([20.0 + i for i in range(20)])["p50"])
    assert summary["queue_wait_ms"]["p50"] == pytest.approx(0.4)
    chroma = summary["stages"]["chroma"]["gpu_ms"]
    assert chroma["p95"] > chroma["p50"]


@pytest.mark.parametrize(
    ("p95_ms", "vram_peak_mib", "vram_total_mib", "expected"),
    [
        (20.0, 2400, 8188, "full-frame"),
        (45.0, 2400, 8188, "tiling"),
        (20.0, 7900, 8188, "tiling"),
    ],
)
def test_decision_uses_only_measured_time_and_vram(
    p95_ms, vram_peak_mib, vram_total_mib, expected
):
    summary = {"gpu_total_ms": {"p95": p95_ms}}
    vram = {"peak_mib": vram_peak_mib, "total_mib": vram_total_mib}
    decision = decide_frame_mode(summary, vram, budget_ms=28.0, vram_margin_mib=512)
    assert decision["mode"] == expected
    assert decision["evidence"]["p95_ms"] == p95_ms
    if expected == "tiling":
        assert "p95" in decision["reason"] or "VRAM" in decision["reason"]
