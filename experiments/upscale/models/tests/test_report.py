from __future__ import annotations

import copy

from model_export.report import render_report


def test_report_names_sources_and_revisions(manifest: dict) -> None:
    text = render_report(manifest)
    assert "NevermindNilas/eranet" in text
    assert "5da1382445ee9c103839a1a127411cf85b823abe" in text
    assert "Artoriuz/ArtCNN" in text


def test_report_without_artifacts_asks_for_a_run(manifest: dict) -> None:
    empty = copy.deepcopy(manifest)
    empty["artifacts"] = {}
    text = render_report(empty)
    assert "Записей нет" in text
    assert "export_models.py" in text


def test_report_renders_parity_rows(manifest: dict) -> None:
    recorded = copy.deepcopy(manifest)
    recorded["artifacts"] = {
        "eranet-n12": {
            "file": "artifacts/eranet-n12.onnx",
            "bytes": 1234,
            "sha256": "a" * 64,
            "conv_nodes": 14,
            "inference_params": 115340,
            "fusion_rel_err": 1.5e-7,
            "parity": {"max_abs": 1.1e-6, "p99": 5.4e-7},
        }
    }
    text = render_report(recorded)
    assert "eranet-n12" in text
    assert "1.10e-06" in text
    assert "5.40e-07" in text
    assert "Fusion N12/N16 в FP32" in text
