from __future__ import annotations

import copy

import pytest

from model_export import ModelExportError
from model_export.manifest import validate_manifest


def test_committed_manifest_is_valid(manifest: dict) -> None:
    validate_manifest(manifest)


def test_revision_must_be_a_full_commit_sha(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["sources"]["eranet"]["revision"] = "master"
    with pytest.raises(ModelExportError, match="40-character"):
        validate_manifest(broken)


def test_source_must_be_a_github_repository(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["sources"]["eranet"]["repo"] = "https://example.com/eranet"
    with pytest.raises(ModelExportError, match="GitHub"):
        validate_manifest(broken)


def test_model_must_reference_a_pinned_source(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["models"][0]["source"] = "nowhere"
    with pytest.raises(ModelExportError, match="unknown source"):
        validate_manifest(broken)


def test_model_weights_must_be_pinned_by_the_source(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["models"][0]["weights"] = "weights/other.pth"
    with pytest.raises(ModelExportError, match="not pinned"):
        validate_manifest(broken)


def test_duplicate_model_ids_are_rejected(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["models"][1]["id"] = broken["models"][0]["id"]
    with pytest.raises(ModelExportError, match="duplicate"):
        validate_manifest(broken)


def test_cache_root_must_be_git_ignored(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["cache_root"] = "models/cache"
    with pytest.raises(ModelExportError, match=".cache"):
        validate_manifest(broken)


def test_pinned_sha256_must_be_full(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["sources"]["artcnn"]["files"][0]["sha256"] = "abc"
    with pytest.raises(ModelExportError, match="sha256"):
        validate_manifest(broken)


def test_tolerance_must_be_ordered(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["parity"]["tolerance"]["p99"] = 1.0
    with pytest.raises(ModelExportError, match="p99"):
        validate_manifest(broken)


def test_parity_input_must_be_one_rgb_frame(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["parity"]["input_shape"] = [2, 3, 90, 160]
    with pytest.raises(ModelExportError, match="1x3xHxW"):
        validate_manifest(broken)


def test_artifact_file_must_stay_inside_the_cache(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["artifacts"] = {
        "eranet-n12": {
            "file": "../outside.onnx",
            "sha256": "0" * 64,
            "parity": {"max_abs": 0.0, "p99": 0.0},
        }
    }
    with pytest.raises(ModelExportError, match="inside the cache"):
        validate_manifest(broken)


def test_artifact_for_unknown_model_is_rejected(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["artifacts"]["ghost"] = {
        "sha256": "0" * 64,
        "parity": {"max_abs": 0.0, "p99": 0.0},
    }
    with pytest.raises(ModelExportError, match="unknown model"):
        validate_manifest(broken)
