"""Exporting the upscale NN models to ONNX and proving numerical parity.

The models are fetched at pinned revisions, converted to ONNX in FP32 and
compared against their PyTorch reference on one deterministic frame. The
manifest records what was pinned and what the run measured; the exported
binaries stay in the git-ignored cache.
"""


class ModelExportError(RuntimeError):
    """A pinned source, an export or a parity check broke its promise."""
