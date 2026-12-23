"""The parity report rendered from the manifest."""

from __future__ import annotations

from model_export.parity import within_tolerance


def _scientific(value: float) -> str:
    return f"{value:.2e}"


def _table(header: list[str], rows: list[list[str]]) -> list[str]:
    lines = [
        "| " + " | ".join(header) + " |",
        "| " + " | ".join("---" for _ in header) + " |",
    ]
    lines.extend("| " + " | ".join(row) + " |" for row in rows)
    return lines


def render_report(manifest: dict) -> str:
    parity = manifest["parity"]
    tolerance = parity["tolerance"]
    shape = "x".join(str(dimension) for dimension in parity["input_shape"])
    lines = [
        "# Апскейл: экспорт моделей и паритет",
        "",
        "Сгенерировано `experiments/upscale/models/export_models.py` из `manifest.json`;",
        "вручную не редактируется.",
        "",
        f"Вход паритета: `{shape}`, seed `{parity['seed']}` — один детерминированный кадр",
        "(градиент, шахматка границ и шум по каналам). Метрика: `|PyTorch - ONNX|` по всем",
        "элементам выхода в FP32; `p99` — 99-й перцентиль ошибки.",
        f"Допуск: max-abs ≤ `{_scientific(tolerance['max_abs'])}`, "
        f"p99 ≤ `{_scientific(tolerance['p99'])}`.",
        "",
        "## Источники",
        "",
    ]
    source_rows = [
        [key, source["repo"], f"`{source['revision']}`", source.get("license", "")]
        for key, source in manifest["sources"].items()
    ]
    lines += _table(["Источник", "Репозиторий", "Ревизия", "Лицензия"], source_rows)
    lines += ["", "## Модели и паритет", ""]
    artifacts = manifest.get("artifacts") or {}
    if not artifacts:
        lines += [
            "Записей нет: выполни `python experiments/upscale/models/export_models.py`.",
        ]
    else:
        model_rows = []
        for model in manifest["models"]:
            artifact = artifacts.get(model["id"])
            if artifact is None:
                continue
            metrics = artifact["parity"]
            model_rows.append(
                [
                    model["id"],
                    model["architecture"],
                    f"{artifact['inference_params']:,}",
                    f"{artifact['bytes']:,}",
                    str(artifact["conv_nodes"]),
                    _scientific(metrics["max_abs"]),
                    _scientific(metrics["p99"]),
                    "да" if within_tolerance(metrics, tolerance) else "нет",
                ]
            )
        lines += _table(
            ["Модель", "Архитектура", "Параметры", "ONNX, байт", "Conv", "max-abs", "p99", "Допуск"],
            model_rows,
        )
        fused = [
            [model["id"], _scientific(artifact["fusion_rel_err"])]
            for model in manifest["models"]
            if (artifact := artifacts.get(model["id"])) and artifact.get("fusion_rel_err") is not None
        ]
        if fused:
            lines += [
                "",
                "## Fusion N12/N16 в FP32",
                "",
                "Многобрабочный блок ERANet свёрнут в одну 3x3 до конвертации; ошибка —",
                "относительное расхождение выхода до и после свёртки на FP32-входе.",
                "",
            ]
            lines += _table(["Модель", "Относительная ошибка"], fused)
        lines += [
            "",
            "## Артефакты",
            "",
            "Бинарники не коммитятся: они лежат в `.cache/upscale-models/artifacts/` и",
            "воспроизводятся скриптом.",
            "",
        ]
        lines += _table(
            ["Модель", "Файл", "sha256"],
            [
                [model["id"], artifact["file"], f"`{artifact['sha256']}`"]
                for model in manifest["models"]
                if (artifact := artifacts.get(model["id"]))
            ],
        )
    return "\n".join(lines) + "\n"
