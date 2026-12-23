"""One run of the export: build, convert, compare and record every model."""

from __future__ import annotations

from pathlib import Path

from model_export import ModelExportError
from model_export.exporter import check_graph, export_onnx
from model_export.inputs import deterministic_frame
from model_export.models import (
    ReferenceModel,
    build_artcnn,
    build_eranet,
    load_eranet_module,
)
from model_export.parity import (
    error_metrics,
    onnx_output,
    torch_output,
    within_tolerance,
)
from model_export.sources import sha256_file


def pinned(sources: dict[str, Path], source: str, path: str) -> Path:
    try:
        return sources[f"{source}:{path}"]
    except KeyError as error:
        raise ModelExportError(f"source {source} does not provide pinned file {path}") from error


def build_reference(model: dict, sources: dict[str, Path]) -> ReferenceModel:
    weights = pinned(sources, model["source"], model["weights"])
    if model["architecture"] == "eranet":
        module = load_eranet_module(pinned(sources, model["source"], "eranet.py"))
        return build_eranet(
            module, weights, model["blocks"], model["width"], model["scale"]
        )
    return build_artcnn(
        weights,
        model["blocks"],
        model["width"],
        model["channels_in"],
        model["channels_out"],
    )


def run_model(
    manifest: dict,
    model: dict,
    sources: dict[str, Path],
    cache_root: Path,
) -> dict:
    export = manifest["export"]
    tolerance = manifest["parity"]["tolerance"]
    frame = deterministic_frame(
        tuple(manifest["parity"]["input_shape"]), manifest["parity"]["seed"]
    )
    reference = build_reference(model, sources)
    artifact_path = cache_root / "artifacts" / f"{model['id']}.onnx"
    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    export_onnx(
        reference.module,
        frame,
        artifact_path,
        opset=export["opset"],
        input_name=export["input_name"],
        output_name=export["output_name"],
    )
    conv_nodes = check_graph(model, artifact_path)
    expected = torch_output(reference.module, frame)
    actual = onnx_output(artifact_path, export["input_name"], frame)
    expected_shape = (
        frame.shape[0],
        model["channels_out"],
        frame.shape[2] * model["scale"],
        frame.shape[3] * model["scale"],
    )
    if tuple(actual.shape) != expected_shape:
        raise ModelExportError(
            f"{model['id']}: ONNX output {tuple(actual.shape)} does not match the "
            f"manifest's {expected_shape} (channels_out, scale)"
        )
    metrics = error_metrics(expected, actual)
    if not within_tolerance(metrics, tolerance):
        raise ModelExportError(
            f"{model['id']}: PyTorch and ONNX disagree beyond tolerance: "
            f"max-abs {metrics['max_abs']:.3e} (limit {tolerance['max_abs']:.1e}), "
            f"p99 {metrics['p99']:.3e} (limit {tolerance['p99']:.1e})"
        )
    return {
        "file": artifact_path.relative_to(cache_root).as_posix(),
        "bytes": artifact_path.stat().st_size,
        "sha256": sha256_file(artifact_path),
        "conv_nodes": conv_nodes,
        "inference_params": reference.inference_params,
        "fusion_rel_err": reference.fusion_rel_err,
        "parity": metrics,
    }


def export_all(
    manifest: dict,
    sources: dict[str, Path],
    cache_root: Path,
    *,
    check_only: bool = False,
) -> dict[str, dict]:
    """Export every model; in check mode compare with the record instead of replacing it."""
    recorded = manifest.get("artifacts") or {}
    tolerance = manifest["parity"]["tolerance"]
    results: dict[str, dict] = {}
    for model in manifest["models"]:
        entry = run_model(manifest, model, sources, cache_root)
        if check_only:
            previous = recorded.get(model["id"])
            if previous is None:
                raise ModelExportError(
                    f"{model['id']}: nothing recorded yet (run without --check to record)"
                )
            if previous["sha256"] != entry["sha256"]:
                raise ModelExportError(
                    f"{model['id']}: artifact sha256 drifted (recorded {previous['sha256']}, "
                    f"rebuilt {entry['sha256']}); pass --force to re-record"
                )
            if not within_tolerance(previous["parity"], tolerance):
                raise ModelExportError(f"{model['id']}: recorded parity is outside tolerance")
            print(
                f"[OK] {model['id']}: sha256 matches, parity "
                f"max-abs {entry['parity']['max_abs']:.3e} p99 {entry['parity']['p99']:.3e}"
            )
        else:
            results[model["id"]] = entry
            print(
                f"[OK] {model['id']}: {entry['bytes']:,} bytes, {entry['conv_nodes']} Conv, "
                f"parity max-abs {entry['parity']['max_abs']:.3e} p99 {entry['parity']['p99']:.3e}"
            )
    return results
