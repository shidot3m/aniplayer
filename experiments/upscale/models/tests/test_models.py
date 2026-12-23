from __future__ import annotations

import torch

from model_export.models import ArtCNNChroma


def test_artcnn_chroma_is_fully_convolutional() -> None:
    model = ArtCNNChroma().eval()
    with torch.no_grad():
        small = model(torch.rand(1, 3, 32, 48))
        large = model(torch.rand(1, 3, 64, 96))
    assert small.shape == (1, 2, 32, 48)
    assert large.shape == (1, 2, 64, 96)


def test_artcnn_chroma_clips_to_unit_range() -> None:
    model = ArtCNNChroma().eval()
    for module in model.modules():
        if isinstance(module, torch.nn.Conv2d):
            torch.nn.init.constant_(module.weight, 5.0)
            torch.nn.init.constant_(module.bias, 5.0)
    with torch.no_grad():
        output = model(torch.rand(1, 3, 16, 16))
    assert float(output.min()) >= 0.0
    assert float(output.max()) <= 1.0
