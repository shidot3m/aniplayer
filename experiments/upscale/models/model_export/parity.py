"""Numerical parity between the PyTorch reference and the exported ONNX."""

from __future__ import annotations

from pathlib import Path

import numpy

from model_export import ModelExportError


def error_metrics(reference: numpy.ndarray, candidate: numpy.ndarray) -> dict[str, float]:
    """max-abs and p99 of |reference - candidate| over every output element.

    The arithmetic is float64 so the metric does not add error of its own;
    p99 is the 99th percentile of the absolute error, the tail a frame-wide
    average would hide.
    """
    if reference.shape != candidate.shape:
        raise ModelExportError(
            f"shape mismatch: reference {reference.shape}, candidate {candidate.shape}"
        )
    error = numpy.abs(reference.astype(numpy.float64) - candidate.astype(numpy.float64))
    return {
        "max_abs": float(error.max()),
        "p99": float(numpy.percentile(error, 99)),
    }


def within_tolerance(metrics: dict[str, float], tolerance: dict[str, float]) -> bool:
    return (
        metrics["max_abs"] <= tolerance["max_abs"]
        and metrics["p99"] <= tolerance["p99"]
    )


def torch_output(model, frame) -> numpy.ndarray:
    """The reference forward pass; torch is imported here so the metrics stay light."""
    import torch

    with torch.no_grad():
        return model(frame).numpy()


def onnx_output(path: Path, input_name: str, frame) -> numpy.ndarray:
    import onnxruntime

    session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    return session.run(None, {input_name: frame.numpy()})[0]
