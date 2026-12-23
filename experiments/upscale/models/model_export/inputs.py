"""The one deterministic frame every parity run shares."""

from __future__ import annotations

import torch


def deterministic_frame(shape: tuple[int, ...], seed: int) -> torch.Tensor:
    """A reproducible 1x3xHxW frame in [0, 1] with three kinds of content.

    One channel each, so a single input exercises every region the networks
    treat differently: a smooth diagonal gradient, a hard checkerboard of
    edges, and uniform noise.
    """
    if len(shape) != 4 or shape[0] != 1 or shape[1] != 3 or min(shape[2:]) <= 0:
        raise ValueError(f"expected a 1x3xHxW shape, got {shape}")
    _, _, height, width = shape
    rows = torch.linspace(0.0, 1.0, height).view(1, 1, height, 1)
    columns = torch.linspace(0.0, 1.0, width).view(1, 1, 1, width)
    gradient = ((rows + columns) / 2).expand(1, 1, height, width)
    checkerboard = (
        (torch.arange(height).view(1, 1, height, 1) // 4)
        + (torch.arange(width).view(1, 1, 1, width) // 4)
    ) % 2
    noise = torch.rand(
        (1, 1, height, width), generator=torch.Generator().manual_seed(seed)
    )
    return torch.cat(
        [gradient, checkerboard.to(torch.float32), noise], dim=1
    ).to(torch.float32)
