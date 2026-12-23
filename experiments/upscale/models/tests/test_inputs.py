from __future__ import annotations

import pytest
import torch

from model_export.inputs import deterministic_frame


def test_same_seed_same_frame() -> None:
    first = deterministic_frame((1, 3, 16, 24), seed=7)
    second = deterministic_frame((1, 3, 16, 24), seed=7)
    assert torch.equal(first, second)


def test_different_seed_changes_the_noise() -> None:
    first = deterministic_frame((1, 3, 16, 24), seed=7)
    second = deterministic_frame((1, 3, 16, 24), seed=8)
    assert not torch.equal(first, second)


def test_frame_is_three_channels_in_unit_range() -> None:
    frame = deterministic_frame((1, 3, 16, 24), seed=7)
    assert frame.shape == (1, 3, 16, 24)
    assert frame.dtype == torch.float32
    assert float(frame.min()) >= 0.0
    assert float(frame.max()) <= 1.0


@pytest.mark.parametrize("shape", [(2, 3, 8, 8), (1, 1, 8, 8), (1, 3, 0, 8)])
def test_shape_must_be_a_single_rgb_frame(shape: tuple[int, ...]) -> None:
    with pytest.raises(ValueError):
        deterministic_frame(shape, seed=0)
