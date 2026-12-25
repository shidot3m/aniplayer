"""Percentiles and the frame-mode verdict from measured samples only."""

from __future__ import annotations

from typing import Any

PERCENTILES = (0.50, 0.95, 0.99)


def percentiles(values: list[float]) -> dict[str, float]:
    """Linear interpolation on sorted values, matching numpy.percentile."""
    if not values:
        raise ValueError("no samples to summarize")
    ordered = sorted(values)
    result: dict[str, float] = {}
    for p in PERCENTILES:
        position = (len(ordered) - 1) * p
        lower = int(position)
        fraction = position - lower
        upper = lower + 1
        value = (
            ordered[lower] * (1 - fraction) + ordered[upper] * fraction
            if upper < len(ordered)
            else ordered[lower]
        )
        result[f"p{int(p * 100)}"] = round(value, 4)
    return result


def summarize_frames(frames: list[dict[str, Any]], stages: tuple[str, ...]) -> dict[str, Any]:
    """Aggregate per-stage GPU times, total GPU time, queue wait and wall time."""
    if not frames:
        raise ValueError("no measured frames")
    stage_stats: dict[str, dict[str, dict[str, float]]] = {}
    for stage in stages:
        values = [
            float(frame["stages"][stage]["gpu_ms"])
            for frame in frames
            if stage in frame.get("stages", {})
        ]
        stage_stats[stage] = {"gpu_ms": percentiles(values)}

    def collect(key: str) -> dict[str, float]:
        return percentiles([float(frame[key]) for frame in frames])

    return {
        "count": len(frames),
        "stages": stage_stats,
        "gpu_total_ms": collect("gpu_total_ms"),
        "queue_wait_ms": collect("queue_wait_ms"),
        "wall_ms": collect("wall_ms"),
    }


def decide_frame_mode(
    summary: dict[str, Any],
    vram: dict[str, float],
    budget_ms: float = 28.0,
    vram_margin_mib: float = 512.0,
) -> dict[str, Any]:
    """Full frame only when both measured p95 latency and measured VRAM headroom fit."""
    p95 = float(summary["gpu_total_ms"]["p95"])
    peak = float(vram["peak_mib"])
    total = float(vram["total_mib"])
    time_ok = p95 <= budget_ms
    vram_ok = peak + vram_margin_mib <= total
    reasons: list[str] = []
    if not time_ok:
        reasons.append(f"p95 {p95:.1f} мс > бюджета {budget_ms:.1f} мс")
    if not vram_ok:
        reasons.append(f"VRAM пик {peak:.0f} МиБ + запас {vram_margin_mib:.0f} МиБ > {total:.0f} МиБ")
    mode = "full-frame" if time_ok and vram_ok else "tiling"
    reason = (
        "полный кадр влезает по замерам"
        if not reasons
        else "тайлинг по замерам: " + "; ".join(reasons)
    )
    return {
        "mode": mode,
        "reason": reason,
        "evidence": {
            "p95_ms": p95,
            "budget_ms": budget_ms,
            "peak_vram_mib": peak,
            "total_vram_mib": total,
            "vram_margin_mib": vram_margin_mib,
        },
    }
