from __future__ import annotations

from pathlib import Path

import onnx
import pytest
from onnx import TensorProto, helper

from model_export import ModelExportError
from model_export.exporter import check_graph, conv_node_count, expected_conv_nodes


def _conv_model(path: Path, convs: int) -> None:
    nodes = []
    initializers = []
    previous = "input"
    for index in range(convs):
        weight = f"weight_{index}"
        initializers.append(
            helper.make_tensor(weight, TensorProto.FLOAT, [1, 1, 3, 3], [0.0] * 9)
        )
        output = f"conv_{index}"
        nodes.append(helper.make_node("Conv", [previous, weight], [output]))
        previous = output
    graph = helper.make_graph(
        nodes,
        "probe",
        [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 1, 8, 8])],
        [helper.make_tensor_value_info(previous, TensorProto.FLOAT, [1, 1, 8, 8])],
        initializers,
    )
    onnx.save(helper.make_model(graph), str(path))


def test_conv_node_count_reads_the_graph(tmp_path: Path) -> None:
    path = tmp_path / "probe.onnx"
    _conv_model(path, convs=3)
    assert conv_node_count(path) == 3


def test_expected_conv_nodes_eranet_is_head_blocks_tail() -> None:
    entry = {"architecture": "eranet", "blocks": 12}
    assert expected_conv_nodes(entry) == 14


def test_expected_conv_nodes_artcnn_is_three_per_block_plus_ends() -> None:
    entry = {"architecture": "artcnn-chroma", "blocks": 8}
    assert expected_conv_nodes(entry) == 27


def test_check_graph_rejects_an_unfused_eranet_export(tmp_path: Path) -> None:
    path = tmp_path / "unfused.onnx"
    _conv_model(path, convs=5)
    entry = {"id": "probe", "architecture": "eranet", "blocks": 2}
    with pytest.raises(ModelExportError, match="5 Conv nodes, expected 4"):
        check_graph(entry, path)


def test_check_graph_accepts_the_expected_count(tmp_path: Path) -> None:
    path = tmp_path / "fused.onnx"
    _conv_model(path, convs=4)
    entry = {"id": "probe", "architecture": "eranet", "blocks": 2}
    assert check_graph(entry, path) == 4
