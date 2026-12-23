"""The PyTorch reference models and the FP32 fusion they must undergo before export."""

from __future__ import annotations

import importlib.util
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy
import onnx
import onnx.numpy_helper as numpy_helper
import torch
from torch import nn

from model_export import ModelExportError
from model_export.inputs import deterministic_frame

# The upstream ERANet self-test calls a fused convolution EXACT below this
# relative error; the export refuses to convert a model that misses it.
FUSION_REL_TOLERANCE = 1e-5
FUSION_PROBE_SHAPE = (1, 3, 32, 32)


@dataclass(frozen=True)
class ReferenceModel:
    """One model ready for export, with the facts the report states about it."""

    module: nn.Module
    inference_params: int
    fusion_rel_err: float | None


def load_eranet_module(path: Path) -> Any:
    spec = importlib.util.spec_from_file_location("eranet_upstream", path)
    if spec is None or spec.loader is None:
        raise ModelExportError(f"cannot import the pinned ERANet module {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ResBlock(nn.Module):
    """The pinned ArtCNN notebook's residual block: conv-SiLU twice, conv, add."""

    def __init__(self, filters: int) -> None:
        super().__init__()
        self.act = nn.SiLU()
        self.conv0 = nn.Conv2d(filters, filters, 3, padding=1)
        self.conv1 = nn.Conv2d(filters, filters, 3, padding=1)
        self.conv2 = nn.Conv2d(filters, filters, 3, padding=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = self.act(self.conv0(x))
        y = self.act(self.conv1(y))
        return self.conv2(y) + x


class ArtCNNChroma(nn.Module):
    """The pinned ArtCNN_R8F64_Chroma graph: 3 -> 64 -> eight blocks -> 2, 1x.

    The architecture is the notebook's ``Model``/``ResBlock`` with the chroma
    head: no pixel shuffle, two output channels and the eval-only clip.
    """

    def __init__(
        self,
        filters: int = 64,
        blocks: int = 8,
        channels_in: int = 3,
        channels_out: int = 2,
    ) -> None:
        super().__init__()
        self.conv0 = nn.Conv2d(channels_in, filters, 3, padding=1)
        self.blocks = nn.ModuleList(ResBlock(filters) for _ in range(blocks))
        self.conv1 = nn.Conv2d(filters, filters, 3, padding=1)
        self.feats = nn.Conv2d(filters, channels_out, 3, padding=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        base = self.conv0(x)
        y = base
        for block in self.blocks:
            y = block(y)
        y = self.conv1(y)
        return torch.clamp(self.feats(y + base), 0.0, 1.0)


def build_eranet(
    module: Any, weights: Path, blocks: int, width: int, scale: int
) -> ReferenceModel:
    """Load a pinned checkpoint and prove the reparameterized fusion in FP32.

    ``EdgeReparamConv`` collapses its multi-branch training unit into one 3x3
    only on the train -> eval transition. That collapse is algebraically
    exact, so the fused eval output must equal the training output to fp32
    roundoff, and only then may it be converted.
    """
    model = module.ERANet(scale=scale, C=width, N=blocks)
    model.load_state_dict(torch.load(weights, map_location="cpu"))
    non_fp32 = [name for name, tensor in model.state_dict().items() if tensor.dtype != torch.float32]
    if non_fp32:
        raise ModelExportError(f"ERANet weights must be FP32 before fusion: {non_fp32[:3]}")
    probe = deterministic_frame(FUSION_PROBE_SHAPE, seed=0)
    model.train()
    with torch.no_grad():
        training_output = model(probe)
    model.eval()
    with torch.no_grad():
        fused_output = model(probe)
    relative = float(
        (training_output - fused_output).abs().max() / (training_output.abs().max() + 1e-9)
    )
    if relative >= FUSION_REL_TOLERANCE:
        raise ModelExportError(f"ERANet FP32 fusion drifted: relative error {relative:.2e}")
    return ReferenceModel(
        module=model,
        inference_params=module.inference_param_count(C=width, N=blocks, scale=scale),
        fusion_rel_err=relative,
    )


def build_artcnn(
    onnx_path: Path,
    blocks: int,
    width: int,
    channels_in: int,
    channels_out: int,
) -> ReferenceModel:
    """Rebuild the notebook architecture and load the pinned ONNX weights into it.

    The upstream repository ships the chroma model only as ONNX, so the
    weights are read from the pinned graph and placed in the torch module the
    notebook defines. The parity check then proves the ONNX graph and the
    torch reference compute the same function.
    """
    model = ArtCNNChroma(
        filters=width, blocks=blocks, channels_in=channels_in, channels_out=channels_out
    )
    graph = onnx.load(str(onnx_path)).graph
    weights = {
        init.name: torch.from_numpy(numpy.array(numpy_helper.to_array(init)))
        for init in graph.initializer
    }
    try:
        state = {"conv0.weight": weights["kernel_oih_0"], "conv0.bias": weights["const_1"]}
        for block in range(blocks):
            kernel = 3 * block + 1
            for conv in range(3):
                state[f"blocks.{block}.conv{conv}.weight"] = weights[f"kernel_oih_{kernel + conv}"]
                state[f"blocks.{block}.conv{conv}.bias"] = weights[
                    f"const_{2 * (kernel + conv) + 1}"
                ]
        last = 3 * blocks + 1
        state["conv1.weight"] = weights[f"kernel_oih_{last}"]
        state["conv1.bias"] = weights[f"const_{2 * last + 1}"]
        state["feats.weight"] = weights[f"kernel_oih_{last + 1}"]
        state["feats.bias"] = weights[f"const_{2 * (last + 1) + 1}"]
    except KeyError as error:
        raise ModelExportError(
            f"pinned ArtCNN ONNX has no initializer {error.args[0]!r}"
        ) from error
    model.load_state_dict(state)
    model.eval()
    return ReferenceModel(
        module=model,
        inference_params=sum(parameter.numel() for parameter in model.parameters()),
        fusion_rel_err=None,
    )
