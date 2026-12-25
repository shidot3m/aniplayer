from q0bench.report import render_report

RESULT = {
    "generated_at": "2026-12-24T00:00:00Z",
    "timing_method": "queue-completion",
    "args": {"frames": 30, "warmup": 3},
    "machine": {"gpu": "NVIDIA GeForce RTX 4060", "driver": "591.86"},
    "device": {"features": [], "shaderF16": False, "timestampQuery": True},
    "clip": "panorama-city",
    "routes": [
        {
            "route": "720p",
            "input": {"width": 1280, "height": 720},
            "output": {"width": 2560, "height": 1440},
            "cold_start_ms": 420.0,
            "cold_start_steps_ms": {"adapter": 10.0, "device": 40.0},
            "frame_count": 40,
            "summary": {
                "stages": {
                    "rgb_to_ycbcr": {"gpu_ms": {"p50": 0.2, "p95": 0.3, "p99": 0.4}},
                    "chroma": {"gpu_ms": {"p50": 40.0, "p95": 48.0, "p99": 52.0}},
                    "compose_rgb": {"gpu_ms": {"p50": 0.2, "p95": 0.3, "p99": 0.4}},
                    "n12": {"gpu_ms": {"p50": 10.0, "p95": 12.0, "p99": 13.0}},
                    "present": {"gpu_ms": {"p50": 0.1, "p95": 0.2, "p99": 0.2}},
                },
                "gpu_total_ms": {"p50": 50.0, "p95": 60.0, "p99": 65.0},
                "queue_wait_ms": {"p50": 0.5, "p95": 1.0, "p99": 1.5},
                "wall_ms": {"p50": 56.0, "p95": 66.0, "p99": 71.0},
            },
            "vram": {
                "baseline_mib": 1200.0,
                "peak_mib": 2600.0,
                "delta_mib": 1400.0,
                "total_mib": 8188.0,
                "sample_count": 120,
                "interval_ms": 50.0,
            },
            "peak_buffers_mib": 1100.0,
            "decision": {
                "mode": "tiling",
                "reason": "measured p95 60.0 ms > 28 ms budget",
                "evidence": {"p95_ms": 60.0, "budget_ms": 28.0},
            },
        }
    ],
}


def test_render_report_includes_stages_cold_start_vram_and_decision():
    text = render_report(RESULT)
    assert "720p → 1440p" in text
    assert "chroma" in text and "n12" in text
    assert "p50" in text and "p95" in text and "p99" in text
    assert "420.0" in text
    assert "2600.0" in text
    assert "tiling" in text
