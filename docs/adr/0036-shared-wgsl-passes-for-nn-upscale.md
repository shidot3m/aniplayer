# 36. NN upscaling runs one shared WGSL pass set in f32

Date: 2026-12-24

Status: accepted ([#122](https://github.com/shidot3m/aniplayer/issues/122))

## Context

The NN upscaler (issue [#118](https://github.com/shidot3m/aniplayer/issues/118)) adds ArtCNN Chroma and ERANet beside Anime4K in the player's WebGPU renderer ([ADR 0015](0015-anime4k-as-a-webgpu-renderer.md), [ADR 0014](0014-webview-is-the-only-playback-backend.md)). The exported ONNX artifacts (issue [#121](https://github.com/shidot3m/aniplayer/issues/121)) are made of six ops only: 3x3 pad-1 convolution, SiLU (sigmoid times its input), residual add, channel repeat (the pixel-unshuffle inverse before depth-to-space), CRD depth-to-space and a final clamp. Both models, and every future NN profile, use the same ops with different shapes and weights - a second shader per model would be a second copy of the same math to keep in parity separately.

The precision decision is already fixed by the epic: Q0 is FP32 and must compute the same without the `shader-f16` feature; Q1 FP16 is a later profile, not a condition of Q0.

## Decision

- **Six WGSL compute passes, one per op, in `src/features/player/renderer/nn/`.** A model is data, not code: a graph JSON over numbered tensor slots plus one flat f32 weights container. The runner executes any model on the same pass set; only bindings, dispatch sizes and weights differ.
- **Everything computes in f32.** No pass declares or enables f16, so Q0 is identical on a device that cannot expose `shader-f16`.
- **The graph is compiled from the pinned ONNX artifacts by the experiment stand** (`experiments/upscale/webgpu/compile_models.py`), and the compiled layer list is re-evaluated against the ONNX Runtime oracle before it is written. The browser harness (`run_parity.py`) proves the WGSL output against the same oracle on a real frame and keeps an Anime4K A+A golden hash beside it.
- **Slot buffers are recycled by liveness.** A frame's intermediates are whole-frame planes; a slot's buffer returns to the pool after the last layer that reads it, so peak memory follows live tensors, not the graph's slot count.

## Considered options

- **One fused mega-shader per model** - rejected: it bakes the model into WGSL, so a new model or profile is a new shader, and the parity harness would have to be rebuilt per model.
- **A generic ONNX interpreter in the webview** - rejected: it drags a protobuf parser and dozens of unused ops into the app to express six, and ONNX Runtime stays what the epic decided it is - the experiment oracle, not the player.
- **A texture-per-tensor layout with packed channels** - rejected for now: NCHW storage buffers match the ONNX weight layout and keep the parity debugging honest; packing is a performance step ([#123](https://github.com/shidot3m/aniplayer/issues/123)) that would need its own measurement.
- **f16 where the device offers it, f32 otherwise** - rejected for Q0: two numeric paths under one profile name would make the parity evidence depend on the machine.

## Consequences

- A new NN model is a graph JSON and a weights file; no WGSL changes.
- The parity harness is the acceptance evidence for the pass set, and it is a browser run (Playwright plus Chrome), not a Vitest test: CI keeps the hermetic tests (parsing, dispatch plan, pass sharing) and the GPU run is reproducible by command.
- The runner is buffer-based; wiring it into the video surface, tiling and VRAM budgets belong to the full-pipeline issue ([#123](https://github.com/shidot3m/aniplayer/issues/123)).
