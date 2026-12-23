"""torch -> ONNX conversion of an FP32 reference model and the graph it must produce."""

from __future__ import annotations

from pathlib import Path

import onnx
import torch
from torch import nn
from torch.export import Dim

from model_export import ModelExportError


def export_onnx(
    model: nn.Module,
    example: torch.Tensor,
    path: Path,
    *,
    opset: int,
    input_name: str,
    output_name: str,
) -> None:
    """Export one eval-mode FP32 model with dynamic H/W, as a single file."""
    height, width = Dim("height"), Dim("width")
    torch.onnx.export(
        model.eval(),
        (example,),
        str(path),
        dynamo=True,
        opset_version=opset,
        input_names=[input_name],
        output_names=[output_name],
        dynamic_shapes={"x": {2: height, 3: width}},
        external_data=False,
    )
    onnx.checker.check_model(str(path))


def conv_node_count(path: Path) -> int:
    return sum(1 for node in onnx.load(str(path)).graph.node if node.op_type == "Conv")


def expected_conv_nodes(model_entry: dict) -> int:
    """The fused graph's Conv count, which is how an unfused export is caught.

    ERANet keeps one 3x3 per block plus the head and tail; if ``eval`` had not
    collapsed the training branches, every block would carry several more.
    ArtCNN keeps three convolutions per residual block plus both ends.
    """
    if model_entry["architecture"] == "eranet":
        return model_entry["blocks"] + 2
    return 3 * model_entry["blocks"] + 3


def check_graph(model_entry: dict, path: Path) -> int:
    count = conv_node_count(path)
    expected = expected_conv_nodes(model_entry)
    if count != expected:
        raise ModelExportError(
            f"{model_entry['id']}: exported graph has {count} Conv nodes, expected {expected}"
        )
    return count
