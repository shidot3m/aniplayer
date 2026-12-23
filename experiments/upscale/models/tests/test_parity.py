from __future__ import annotations

import numpy
import pytest

from model_export import ModelExportError
from model_export.parity import error_metrics, within_tolerance


def test_identical_outputs_have_zero_error() -> None:
    frame = numpy.random.default_rng(1).random((1, 2, 4, 4), dtype=numpy.float32)
    assert error_metrics(frame, frame) == {"max_abs": 0.0, "p99": 0.0}


def test_max_abs_is_the_largest_elementwise_error() -> None:
    reference = numpy.zeros((4,), dtype=numpy.float32)
    candidate = numpy.array([0.0, 0.5, -0.25, 0.125], dtype=numpy.float32)
    assert error_metrics(reference, candidate)["max_abs"] == pytest.approx(0.5)


def test_p99_is_the_upper_tail_not_the_mean() -> None:
    reference = numpy.zeros((100,), dtype=numpy.float32)
    candidate = numpy.zeros((100,), dtype=numpy.float32)
    candidate[0] = 1.0
    metrics = error_metrics(reference, candidate)
    assert metrics["max_abs"] == pytest.approx(1.0)
    assert metrics["p99"] == pytest.approx(numpy.percentile([1.0] + [0.0] * 99, 99))


def test_shape_mismatch_is_an_error() -> None:
    with pytest.raises(ModelExportError, match="shape"):
        error_metrics(numpy.zeros((1, 2)), numpy.zeros((1, 3)))


def test_tolerance_needs_both_bounds() -> None:
    tolerance = {"max_abs": 1e-4, "p99": 1e-5}
    assert within_tolerance({"max_abs": 1e-4, "p99": 1e-5}, tolerance)
    assert not within_tolerance({"max_abs": 2e-4, "p99": 0.0}, tolerance)
    assert not within_tolerance({"max_abs": 0.0, "p99": 2e-5}, tolerance)
