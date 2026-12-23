"""The model manifest: pinned sources, model entries and recorded artifacts."""

from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path

from model_export import ModelExportError

SCHEMA = "aniplayer.upscale-models/1"
REVISION_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
GITHUB_PREFIX = "https://github.com/"
ARCHITECTURES = ("eranet", "artcnn-chroma")


def load_manifest(path: Path) -> dict:
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except OSError as error:
        raise ModelExportError(f"cannot read manifest {path}: {error}") from error
    except json.JSONDecodeError as error:
        raise ModelExportError(f"manifest {path} is not JSON: {error}") from error
    validate_manifest(manifest)
    return manifest


def save_manifest(path: Path, manifest: dict) -> None:
    payload = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    with tempfile.NamedTemporaryFile(
        "w", encoding="utf-8", dir=path.parent, delete=False, suffix=".tmp", newline="\n"
    ) as handle:
        handle.write(payload)
        temporary = Path(handle.name)
    temporary.replace(path)


def validate_manifest(manifest: dict) -> None:
    """The structural promises the manifest makes, checked before any download."""
    if manifest.get("schema") != SCHEMA:
        raise ModelExportError(f"manifest schema must be {SCHEMA!r}")
    if not str(manifest.get("cache_root", "")).startswith(".cache/"):
        raise ModelExportError("cache_root must stay inside the git-ignored .cache/")
    export = manifest.get("export") or {}
    if not isinstance(export.get("opset"), int) or export["opset"] <= 0:
        raise ModelExportError("export.opset must be a positive integer")
    for key in ("input_name", "output_name"):
        if not export.get(key):
            raise ModelExportError(f"export.{key} must name the ONNX tensor")
    sources = manifest.get("sources") or {}
    if not sources:
        raise ModelExportError("the manifest must pin at least one source")
    for key, source in sources.items():
        if not str(source.get("repo", "")).startswith(GITHUB_PREFIX):
            raise ModelExportError(f"source {key} must point at a GitHub repository")
        revision = str(source.get("revision", ""))
        if not REVISION_RE.match(revision):
            raise ModelExportError(
                f"source {key} needs a full 40-character revision, got {revision!r}"
            )
        files = source.get("files") or []
        paths = [entry.get("path") for entry in files]
        if not files or len(set(paths)) != len(paths):
            raise ModelExportError(f"source {key} must pin at least one distinct file")
        for entry in files:
            pinned_path = Path(str(entry.get("path")))
            if pinned_path.is_absolute() or ".." in pinned_path.parts:
                raise ModelExportError(
                    f"source {key} file {entry.get('path')!r} must stay inside the source"
                )
            if not SHA256_RE.match(str(entry.get("sha256", ""))):
                raise ModelExportError(f"source {key} file {entry.get('path')!r} needs a sha256")
    models = manifest.get("models") or []
    if not models:
        raise ModelExportError("the manifest must name at least one model")
    seen: set[str] = set()
    for model in models:
        model_id = model.get("id")
        if not model_id or model_id in seen:
            raise ModelExportError(f"duplicate or missing model id: {model_id!r}")
        seen.add(model_id)
        if model.get("architecture") not in ARCHITECTURES:
            raise ModelExportError(
                f"model {model_id} has unknown architecture {model.get('architecture')!r}"
            )
        source = sources.get(model.get("source"))
        if source is None:
            raise ModelExportError(
                f"model {model_id} points at unknown source {model.get('source')!r}"
            )
        if model.get("weights") not in {entry.get("path") for entry in source["files"]}:
            raise ModelExportError(
                f"model {model_id} weights {model.get('weights')!r} are not pinned by its source"
            )
        for key in ("blocks", "width", "scale", "channels_in", "channels_out"):
            if not isinstance(model.get(key), int) or model[key] <= 0:
                raise ModelExportError(f"model {model_id} needs a positive integer {key}")
    parity = manifest.get("parity") or {}
    shape = parity.get("input_shape") or []
    if (
        len(shape) != 4
        or not all(isinstance(dimension, int) for dimension in shape)
        or shape[0] != 1
        or shape[1] != 3
        or min(shape[2:]) <= 0
    ):
        raise ModelExportError(f"parity input_shape must be 1x3xHxW, got {shape!r}")
    if not isinstance(parity.get("seed"), int):
        raise ModelExportError("parity.seed must be an integer")
    tolerance = parity.get("tolerance") or {}
    max_abs, p99 = tolerance.get("max_abs"), tolerance.get("p99")
    if not isinstance(max_abs, (int, float)) or not isinstance(p99, (int, float)):
        raise ModelExportError("parity tolerance needs numeric max_abs and p99")
    if not 0 < p99 <= max_abs:
        raise ModelExportError("parity tolerance must satisfy 0 < p99 <= max_abs")
    for model_id, artifact in (manifest.get("artifacts") or {}).items():
        if model_id not in seen:
            raise ModelExportError(f"recorded artifact for unknown model {model_id!r}")
        artifact_path = Path(str(artifact.get("file", "")))
        if not artifact_path.parts or artifact_path.is_absolute() or ".." in artifact_path.parts:
            raise ModelExportError(
                f"artifact {model_id} file {artifact.get('file')!r} must stay inside the cache"
            )
        if not SHA256_RE.match(str(artifact.get("sha256", ""))):
            raise ModelExportError(f"artifact {model_id} needs a sha256")
        metrics = artifact.get("parity") or {}
        if not isinstance(metrics.get("max_abs"), (int, float)) or not isinstance(
            metrics.get("p99"), (int, float)
        ):
            raise ModelExportError(f"artifact {model_id} needs parity metrics")
