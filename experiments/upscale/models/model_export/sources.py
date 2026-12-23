"""Fetching the pinned upstream files into the cache and verifying their bytes."""

from __future__ import annotations

import hashlib
import urllib.request
from pathlib import Path

from model_export import ModelExportError

RAW_URL = "https://raw.githubusercontent.com/{repo}/{revision}/{path}"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def source_url(source: dict, path: str) -> str:
    repo = source["repo"].removeprefix("https://github.com/").strip("/")
    if not repo:
        raise ModelExportError(f"source {source.get('repo')!r} is not a GitHub repository")
    return RAW_URL.format(repo=repo, revision=source["revision"], path=path)


def download(url: str, destination: Path) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": "aniplayer-upscale-models"})
    partial = destination.with_name(destination.name + ".part")
    with urllib.request.urlopen(request, timeout=120) as response, partial.open("wb") as handle:
        while chunk := response.read(1 << 20):
            handle.write(chunk)
    # Only a complete download becomes a cached pinned file: an interrupted run
    # must not leave a truncated file behind that the next run then rejects.
    partial.replace(destination)


def fetch_source_files(manifest: dict, cache_root: Path, *, force: bool = False) -> dict[str, Path]:
    """Download every pinned file that is missing and verify every hash.

    Returns one path per ``<source>:<path>`` key. A cached file with a wrong
    hash is an error, never a silent re-download: the pin is what makes the
    export reproducible, and a changed upstream byte must be a decision.
    """
    files: dict[str, Path] = {}
    for key, source in manifest["sources"].items():
        for entry in source["files"]:
            destination = cache_root / "sources" / key / entry["path"]
            files[f"{key}:{entry['path']}"] = destination
            if destination.is_file() and not force:
                if sha256_file(destination) != entry["sha256"]:
                    raise ModelExportError(
                        f"{destination} does not match its pinned sha256; pass --force to re-download"
                    )
                continue
            destination.parent.mkdir(parents=True, exist_ok=True)
            url = source_url(source, entry["path"])
            print(f"[fetch] {url}")
            download(url, destination)
            actual = sha256_file(destination)
            if actual != entry["sha256"]:
                raise ModelExportError(
                    f"{destination} has sha256 {actual}, the manifest pins {entry['sha256']}"
                )
    return files
