from __future__ import annotations

import hashlib
from pathlib import Path

from model_export.sources import sha256_file, source_url


def test_sha256_file_hashes_bytes(tmp_path: Path) -> None:
    path = tmp_path / "blob.bin"
    path.write_bytes(b"aniplayer")
    assert sha256_file(path) == hashlib.sha256(b"aniplayer").hexdigest()


def test_source_url_is_the_pinned_raw_file() -> None:
    revision = "0" * 40
    source = {"repo": "https://github.com/Artoriuz/ArtCNN", "revision": revision}
    assert (
        source_url(source, "ONNX/ArtCNN_R8F64_Chroma.onnx")
        == f"https://raw.githubusercontent.com/Artoriuz/ArtCNN/{revision}/ONNX/ArtCNN_R8F64_Chroma.onnx"
    )
