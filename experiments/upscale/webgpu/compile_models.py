"""Compiles the exported ONNX artifacts into the NN pass graph the WebGPU runner reads.

The artifacts are the parity source of truth: this script walks each pinned graph in
topological order, maps its nodes onto the runner's layer vocabulary and writes, per model,
a ``graph.json`` (layers over numbered tensor slots), a flat ``weights.bin`` (f32, the
tensors the graph references), the deterministic input frame and the ONNX Runtime oracle
output for it.

Every graph is re-evaluated with the compiled layers before it is written, so a layer
list that drifted from the ONNX graph fails here instead of surfacing as a mystery
mismatch in the browser.

Run from a checkout with the exported artifacts in ``.cache/upscale-models/artifacts/``::

    python experiments/upscale/webgpu/compile_models.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy
import onnx
import onnx.numpy_helper as numpy_helper

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
MODELS_STAND = HERE.parent / "models"
sys.path.insert(0, str(MODELS_STAND))

SCHEMA = "aniplayer.nn-graph/1"


class GraphError(Exception):
    """The pinned ONNX graph holds something the pass set cannot express."""


class WeightSink:
    """One flat f32 container; a tensor is an offset and a length in floats."""

    def __init__(self) -> None:
        self.parts: list[numpy.ndarray] = []
        self.offset = 0

    def add(self, tensor: numpy.ndarray) -> dict[str, int]:
        flat = numpy.ascontiguousarray(tensor, dtype=numpy.float32).reshape(-1)
        ref = {"offset": self.offset, "length": int(flat.size)}
        self.parts.append(flat)
        self.offset += int(flat.size)
        return ref

    def values(self) -> numpy.ndarray:
        if not self.parts:
            return numpy.zeros(0, dtype=numpy.float32)
        return numpy.concatenate(self.parts)


def _attributes(node: onnx.NodeProto) -> dict[str, Any]:
    return {attribute.name: onnx.helper.get_attribute_value(attribute) for attribute in node.attribute}


def _clip_bounds(node: onnx.NodeProto, inits: dict[str, numpy.ndarray]) -> tuple[float, float]:
    if len(node.input) >= 3:
        return float(inits[node.input[1]]), float(inits[node.input[2]])
    attributes = _attributes(node)
    return float(attributes.get("min", -numpy.inf)), float(attributes.get("max", numpy.inf))


def compile_graph(graph: onnx.GraphProto) -> tuple[dict[str, Any], numpy.ndarray]:
    """Maps one ONNX graph onto layers; returns the graph JSON (sans id) and its weights."""
    inits = {initializer.name: numpy_helper.to_array(initializer) for initializer in graph.initializer}
    sink = WeightSink()
    layers: list[dict[str, Any]] = []
    slots: dict[str, int] = {graph.input[0].name: 0}
    channels: dict[int, int] = {0: int(graph.input[0].type.tensor_type.shape.dim[1].dim_value)}
    next_slot = 1

    def new_slot(name: str, carried: int) -> int:
        nonlocal next_slot
        slots[name] = next_slot
        channels[next_slot] = carried
        next_slot += 1
        return slots[name]

    def slot(name: str) -> int:
        if name not in slots:
            raise GraphError(f"tensor {name!r} is read before a layer produced it")
        return slots[name]

    sigmoid_source: dict[str, str] = {}
    unsqueezed: dict[str, tuple[str, int]] = {}
    expanded: dict[str, tuple[str, int]] = {}

    for node in graph.node:
        inputs, outputs = list(node.input), list(node.output)
        attributes = _attributes(node)
        match node.op_type:
            case "Conv":
                kernel = inits[inputs[1]]
                out_channels, in_channels = int(kernel.shape[0]), int(kernel.shape[1])
                if channels[slot(inputs[0])] != in_channels:
                    raise GraphError(f"{outputs[0]}: conv expects {in_channels} channels")
                if (
                    attributes.get("kernel_shape") != [3, 3]
                    or attributes.get("pads") != [1, 1, 1, 1]
                    or attributes.get("strides") not in (None, [1, 1])
                    or attributes.get("dilations") not in (None, [1, 1])
                    or attributes.get("group", 1) != 1
                ):
                    raise GraphError(f"{outputs[0]}: only 3x3 stride-1 pad-1 convs are expressed")
                bias = inits[inputs[2]] if len(inputs) > 2 else numpy.zeros(out_channels)
                layers.append(
                    {
                        "op": "conv",
                        "input": slot(inputs[0]),
                        "output": new_slot(outputs[0], out_channels),
                        "inChannels": in_channels,
                        "outChannels": out_channels,
                        "weights": sink.add(kernel),
                        "bias": sink.add(bias),
                    }
                )
            case "Sigmoid":
                sigmoid_source[outputs[0]] = inputs[0]
            case "Mul":
                first, second = inputs
                if sigmoid_source.get(second) == first:
                    source = first
                elif sigmoid_source.get(first) == second:
                    source = second
                else:
                    raise GraphError(f"{outputs[0]}: mul is not the sigmoid half of a SiLU")
                layers.append(
                    {
                        "op": "silu",
                        "input": slot(source),
                        "output": new_slot(outputs[0], channels[slot(source)]),
                    }
                )
            case "Add":
                first, second = inputs
                if channels[slot(first)] != channels[slot(second)]:
                    raise GraphError(f"{outputs[0]}: add operands disagree on channels")
                layers.append(
                    {
                        "op": "add",
                        "input": slot(first),
                        "other": slot(second),
                        "output": new_slot(outputs[0], channels[slot(first)]),
                    }
                )
            case "Clip":
                low, high = _clip_bounds(node, inits)
                layers.append(
                    {
                        "op": "clip",
                        "input": slot(inputs[0]),
                        "output": new_slot(outputs[0], channels[slot(inputs[0])]),
                        "min": low,
                        "max": high,
                    }
                )
            case "DepthToSpace":
                block = int(attributes["blocksize"])
                if attributes.get("mode") != b"CRD":
                    raise GraphError(f"{outputs[0]}: only CRD depth-to-space is expressed")
                carried = channels[slot(inputs[0])]
                if carried % (block * block) != 0:
                    raise GraphError(f"{outputs[0]}: cannot fold {carried} channels by {block}")
                layers.append(
                    {
                        "op": "depthToSpace",
                        "input": slot(inputs[0]),
                        "output": new_slot(outputs[0], carried // (block * block)),
                        "blockSize": block,
                    }
                )
            case "Unsqueeze":
                unsqueezed[outputs[0]] = (inputs[0], int(inits[inputs[1]][0]))
            case "Expand":
                base, axis = unsqueezed[inputs[0]]
                shape = [int(value) for value in inits[inputs[1]]]
                if shape[axis] < 1:
                    raise GraphError(f"{outputs[0]}: expand does not name a channel factor")
                expanded[outputs[0]] = (base, shape[axis])
            case "Shape" | "Concat":
                continue  # only feed the reshape target, which the expand factor already states
            case "Reshape":
                if inputs[0] not in expanded:
                    raise GraphError(f"{outputs[0]}: reshape is not the repeat-interleave tail")
                base, factor = expanded[inputs[0]]
                layers.append(
                    {
                        "op": "repeatChannels",
                        "input": slot(base),
                        "output": new_slot(outputs[0], channels[slot(base)] * factor),
                        "factor": factor,
                    }
                )
            case other:
                raise GraphError(f"{outputs[0]}: unsupported op {other}")

    output_name = graph.output[0].name
    compiled = {
        "schema": SCHEMA,
        "inputChannels": channels[0],
        "outputChannels": channels[slot(output_name)],
        "output": slot(output_name),
        "slots": next_slot,
        "layers": layers,
    }
    return compiled, sink.values()


def evaluate(compiled: dict[str, Any], weights: numpy.ndarray, frame: numpy.ndarray) -> numpy.ndarray:
    """Runs the compiled layers on numpy with torch's conv, as an independent check."""
    import torch
    from torch import nn

    tensors: dict[int, torch.Tensor] = {0: torch.from_numpy(frame[0].copy())}
    for layer in compiled["layers"]:
        op = layer["op"]
        source = tensors[layer["input"]]
        if op == "conv":
            kernel_flat = weights[
                layer["weights"]["offset"] : layer["weights"]["offset"] + layer["weights"]["length"]
            ]
            kernel = torch.from_numpy(
                kernel_flat.reshape(layer["outChannels"], layer["inChannels"], 3, 3).copy()
            )
            bias = torch.from_numpy(
                weights[layer["bias"]["offset"] : layer["bias"]["offset"] + layer["bias"]["length"]].copy()
            )
            tensors[layer["output"]] = nn.functional.conv2d(source, kernel, bias, padding=1)
        elif op == "silu":
            tensors[layer["output"]] = source * torch.sigmoid(source)
        elif op == "add":
            tensors[layer["output"]] = source + tensors[layer["other"]]
        elif op == "clip":
            tensors[layer["output"]] = source.clamp(layer["min"], layer["max"])
        elif op == "depthToSpace":
            block = layer["blockSize"]
            out_channels, height, width = (
                source.shape[0] // (block * block),
                source.shape[1],
                source.shape[2],
            )
            folded = source.reshape(out_channels, block, block, height, width)
            tensors[layer["output"]] = folded.permute(0, 3, 1, 4, 2).reshape(
                out_channels, height * block, width * block
            )
        elif op == "repeatChannels":
            tensors[layer["output"]] = torch.repeat_interleave(source, layer["factor"], dim=0)
        else:
            raise GraphError(f"evaluate does not know {op}")
    return tensors[compiled["output"]].numpy()[None]


def error_metrics(reference: numpy.ndarray, candidate: numpy.ndarray) -> dict[str, float]:
    error = numpy.abs(reference.astype(numpy.float64) - candidate.astype(numpy.float64))
    return {"max_abs": float(error.max()), "p99": float(numpy.percentile(error, 99))}


def main() -> int:
    from model_export.inputs import deterministic_frame
    from model_export.parity import onnx_output

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=HERE / "generated")
    args = parser.parse_args()

    manifest = json.loads((MODELS_STAND / "manifest.json").read_text(encoding="utf-8"))
    parity = manifest["parity"]
    shape = tuple(parity["input_shape"])
    tolerance = parity["tolerance"]
    cache_root = REPO / manifest["cache_root"]
    frame = deterministic_frame(shape, parity["seed"])

    index = []
    for entry in manifest["models"]:
        model_id = entry["id"]
        artifact = cache_root / manifest["artifacts"][model_id]["file"]
        if not artifact.exists():
            raise SystemExit(f"missing {artifact}; run experiments/upscale/models/export_models.py first")

        graph = onnx.load(str(artifact)).graph
        compiled, weights = compile_graph(graph)
        compiled["id"] = model_id

        oracle = onnx_output(artifact, manifest["export"]["input_name"], frame)
        reference = evaluate(compiled, weights, frame.numpy())
        metrics = error_metrics(oracle, reference)
        if metrics["max_abs"] > tolerance["max_abs"]:
            raise GraphError(
                f"{model_id}: compiled layers drift from the ONNX oracle by {metrics['max_abs']:.3e}"
            )

        target = args.out / model_id
        target.mkdir(parents=True, exist_ok=True)
        (target / "graph.json").write_text(json.dumps(compiled, indent=2), encoding="utf-8")
        (target / "weights.bin").write_bytes(weights.tobytes())
        (target / "input.bin").write_bytes(frame.numpy().tobytes())
        (target / "oracle.bin").write_bytes(oracle.tobytes())
        meta = {
            "id": model_id,
            "width": shape[3],
            "height": shape[2],
            "inputChannels": compiled["inputChannels"],
            "outputChannels": compiled["outputChannels"],
            "tolerance": tolerance,
            "compiledParity": metrics,
            "oracleParity": manifest["artifacts"][model_id]["parity"],
        }
        (target / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        index.append({"id": model_id, "meta": f"{model_id}/meta.json"})
        print(
            f"{model_id}: {len(compiled['layers'])} layers, {compiled['slots']} slots, "
            f"{weights.size} weights, oracle-parity max-abs {metrics['max_abs']:.2e}"
        )

    (args.out / "index.json").write_text(json.dumps({"models": index}, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
