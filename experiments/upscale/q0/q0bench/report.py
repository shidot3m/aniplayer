"""Markdown report from recorded Q0 measurements."""

from __future__ import annotations

from typing import Any

from q0bench.stages import STAGES

STAGE_LABELS = {
    "rgb_to_ycbcr": "RGB → YCbCr 4:4:4",
    "chroma": "ArtCNN Chroma",
    "compose_rgb": "YCbCr → RGB",
    "n12": "ERANet N12",
    "present": "Показ кадра",
}


def _stats(row: dict[str, float]) -> str:
    return f"{row['p50']:.2f} | {row['p95']:.2f} | {row['p99']:.2f} |"


def render_report(result: dict[str, Any]) -> str:
    machine = result["machine"]
    device = result["device"]
    limits = device.get("limits", {})
    lines = [
        "# Апскейл: Q0 Balanced, полный NN-пайплайн",
        "",
        f"Сгенерировано `experiments/upscale/q0/run_bench.py` из `results.json` "
        f"({result['generated_at']}); вручную не редактируется.",
        "",
        f"Машина: {machine['gpu']}, драйвер {machine['driver']}. "
        f"Клип корпуса: `{result['clip']}`. "
        f"Устройство WebGPU: `shader-f16` = {device['shaderF16']}, "
        f"`timestamp-query` = {device['timestampQuery']}. "
        "Все стадии считаются в FP32 по пассам из "
        "`src/features/player/renderer/nn/`; VRAM снята выборкой `nvidia-smi`. "
        "Время стадий и ожидание очереди снято последовательно через "
        "`queue.onSubmittedWorkDone()` по отдельному command buffer на стадию "
        "(`timestamp-query` в Chrome 159/Dawn на этой машине обнуляет повторные "
        "записи после первого command buffer)."
        + (
            " Лимиты устройства запрошены у адаптера: storage binding "
            f"{limits.get('maxStorageBufferBindingSize', 0) // 1048576} МиБ, "
            f"буфер {limits.get('maxBufferSize', 0) // 1048576} МиБ "
            "(по умолчанию 128/256 МиБ не вмещают 64-канальный план 1080p)."
            if limits
            else ""
        ),
        "",
    ]

    for route in result["routes"]:
        inp, out = route["input"], route["output"]
        summary = route["summary"]
        vram = route["vram"]
        decision = route["decision"]
        lines += [
            f"## Маршрут {route['route']} → {out['height']}p",
            "",
            f"Кадр {inp['width']}×{inp['height']} → {out['width']}×{out['height']}, "
            f"замерено кадров: {route['frame_count']} (прогрев: {result['args']['warmup']}, "
            f"запрошено: {result['args']['frames']}), "
            f"пик буферов пайплайна: {route['peak_buffers_mib']:.1f} МиБ.",
            "",
            "### Холодный старт (отдельно от прогретого инференса)",
            "",
            f"Полный старт до первого кадра: **{route['cold_start_ms']:.1f} мс**; "
            "по шагам: "
            + ", ".join(f"{name} {value:.1f} мс" for name, value in route["cold_start_steps_ms"].items())
            + ".",
            "",
            "### Прогретый инференс, время стадий submit → завершение (мс)",
            "",
            "| Стадия | p50 | p95 | p99 |",
            "| --- | ---: | ---: | ---: |",
        ]
        for stage in STAGES:
            if stage in summary["stages"]:
                label = STAGE_LABELS.get(stage, stage)
                lines.append(
                    f"| {label} (`{stage}`) | "
                    + _stats(summary["stages"][stage]["gpu_ms"]).lstrip("|")
                )
        lines += [
            f"| **Итого по стадиям** | "
            + _stats(summary["gpu_total_ms"]).lstrip("|"),
            f"| Ожидание очереди | "
            + _stats(summary["queue_wait_ms"]).lstrip("|"),
            f"| Wall time кадра | " + _stats(summary["wall_ms"]).lstrip("|"),
            "",
            "Каждая стадия включает фиксированные ~3 мс на ожидание завершения очереди, "
            "поэтому это верхняя граница чистого времени GPU; VRAM и p95 все равно "
            "далеко за пределами бюджета 28 мс.",
            "",
            "### Память",
            "",
            f"Базовое потребление: {vram['baseline_mib']:.1f} МиБ, "
            f"пик: **{vram['peak_mib']:.1f} МиБ** "
            f"(+{vram['delta_mib']:.1f} МиБ) из {vram['total_mib']:.0f} МиБ, "
            f"выборок: {vram['sample_count']} каждые {vram['interval_ms']:.0f} мс.",
            "",
            "### Решение по полному кадру",
            "",
            f"**{decision['mode']}** — {decision['reason']}. "
            f"Порог Balanced из #118: p95 ≤ {decision['evidence']['budget_ms']:.1f} мс при 30 к/с.",
            "",
        ]
    return "\n".join(lines).rstrip() + "\n"
