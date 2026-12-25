/**
 * GPU-resident Q0 Balanced pipeline for the measurement stand.
 *
 * Uses the app's shared WGSL NN passes (`src/features/player/renderer/nn/`) and parsed
 * model graphs, with RGB -> YCbCr 4:4:4 and YCbCr -> RGB conversion passes around
 * ArtCNN Chroma, followed by ERANet N12 at 2x. Weights and scratch buffers live across
 * frames. Each stage is submitted as its own command buffer and awaited with
 * `queue.onSubmittedWorkDone()` before the next stage: Chrome 159 / Dawn collapses
 * repeated `timestamp-query` writes and multi-buffer `mapAsync` fences after the first
 * command buffer, while queue completion gives monotonic per-stage times when serialized.
 */

import {
  createNnPasses,
  type NnLayerDims,
  type NnModel,
  type NnPassSet,
  SlotPool,
} from "../../../src/features/player/renderer/nn";
import { ModelResources } from "./resources";
import { type ConversionPipelines, createConversionPipelines, paramsBuffer } from "./shaders";

export const STAGES = ["rgb_to_ycbcr", "chroma", "compose_rgb", "n12", "present"] as const;
export type StageId = (typeof STAGES)[number];

export interface FrameSample {
  index: number;
  queue_wait_ms: number;
  gpu_total_ms: number;
  wall_ms: number;
  stages: Record<StageId, { gpu_ms: number }>;
  peak_buffers_bytes: number;
  video_time_sec: number;
}

const MARKER_BYTES = 4;

export class Q0BalancedPipeline {
  private readonly nnPasses: NnPassSet;
  private readonly convert: ConversionPipelines;
  private readonly markerSource: GPUBuffer;
  private readonly markerTarget: GPUBuffer;
  private readonly pool: SlotPool;
  private readonly rgbaBuffer: GPUBuffer;
  private readonly ycbcrBuffer: GPUBuffer;
  private readonly chromaBuffer: GPUBuffer;
  private readonly rgbBuffer: GPUBuffer;
  private readonly n12Buffer: GPUBuffer;
  private readonly ycbcrParams: GPUBuffer;
  private readonly composeParams: GPUBuffer;
  private readonly presentParams: GPUBuffer;
  private readonly chromaResources: ModelResources;
  private readonly n12Resources: ModelResources;

  constructor(
    private readonly device: GPUDevice,
    chroma: NnModel,
    n12: NnModel,
    readonly width: number,
    readonly height: number,
  ) {
    this.nnPasses = createNnPasses(device);
    this.convert = createConversionPipelines(device);
    this.markerSource = device.createBuffer({ size: MARKER_BYTES, usage: GPUBufferUsage.COPY_SRC });
    this.markerTarget = device.createBuffer({ size: MARKER_BYTES, usage: GPUBufferUsage.COPY_DST });
    this.pool = new SlotPool(device);

    const inputPlane = width * height;
    const outWidth = width * 2;
    const outHeight = height * 2;
    const outPlane = outWidth * outHeight;
    this.rgbaBuffer = device.createBuffer({
      size: inputPlane * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.ycbcrBuffer = device.createBuffer({
      size: inputPlane * 3 * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    this.chromaBuffer = device.createBuffer({
      size: inputPlane * 2 * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    this.rgbBuffer = device.createBuffer({
      size: inputPlane * 3 * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    this.n12Buffer = device.createBuffer({
      size: outPlane * 3 * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    this.ycbcrParams = paramsBuffer(device, width, height, 4);
    this.composeParams = paramsBuffer(device, width, height, 3);
    this.presentParams = paramsBuffer(device, outWidth, outHeight, 3);
    this.chromaResources = new ModelResources(device, chroma, width, height);
    this.n12Resources = new ModelResources(device, n12, width, height);
  }

  peakBufferBytes(): number {
    return (
      this.markerSource.size +
      this.markerTarget.size +
      this.rgbaBuffer.size +
      this.ycbcrBuffer.size +
      this.chromaBuffer.size +
      this.rgbBuffer.size +
      this.n12Buffer.size +
      this.pool.byteSize() +
      this.chromaResources.byteSize() +
      this.n12Resources.byteSize()
    );
  }

  /** Runs one full frame, returning sequential GPU time per stage and queue wait. */
  async runFrame(
    index: number,
    rgba: Uint8Array,
    videoTimeSec: number,
    frameReadyPerfMs: number,
    canvasView: GPUTextureView,
  ): Promise<FrameSample> {
    if (rgba.byteLength !== this.rgbaBuffer.size) {
      throw new Error(`rgba frame has ${rgba.byteLength} bytes, expected ${this.rgbaBuffer.size}`);
    }
    // Measure queue wait before uploading the frame, so RGBA transfer is excluded.
    const marker = this.device.createCommandEncoder();
    marker.copyBufferToBuffer(this.markerSource, 0, this.markerTarget, 0, MARKER_BYTES);
    const markerSubmit = performance.now();
    this.device.queue.submit([marker.finish()]);
    await this.device.queue.onSubmittedWorkDone();
    const queueWaitMs = Math.max(0, performance.now() - markerSubmit);
    this.device.queue.writeBuffer(this.rgbaBuffer, 0, rgba);

    const inputDims: NnLayerDims = { width: this.width, height: this.height, channels: 3 };
    const flatWorkgroups: [number, number, number] = [
      Math.ceil((this.width * this.height) / 64),
      1,
      1,
    ];
    const stages = {} as Record<StageId, { gpu_ms: number }>;

    const runStage = async (
      id: StageId,
      encode: (
        dispatch: (
          pipeline: GPUComputePipeline,
          bindGroup: GPUBindGroup,
          workgroups: [number, number, number],
        ) => void,
      ) => void,
    ): Promise<void> => {
      const encoder = this.device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      encode((pipeline, bindGroup, workgroups) => {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.dispatchWorkgroups(...workgroups);
      });
      pass.end();
      const submit = performance.now();
      this.device.queue.submit([encoder.finish()]);
      await this.device.queue.onSubmittedWorkDone();
      stages[id] = { gpu_ms: round(Math.max(0, performance.now() - submit)) };
    };

    await runStage("rgb_to_ycbcr", (dispatch) =>
      dispatch(
        this.convert.rgbToYCbCr,
        this.device.createBindGroup({
          layout: this.convert.rgbToYCbCr.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.rgbaBuffer } },
            { binding: 1, resource: { buffer: this.ycbcrBuffer } },
            { binding: 2, resource: { buffer: this.ycbcrParams } },
          ],
        }),
        flatWorkgroups,
      ),
    );

    await runStage("chroma", (dispatch) =>
      this.chromaResources.encode(
        dispatch,
        this.pool,
        this.nnPasses,
        this.ycbcrBuffer,
        this.chromaBuffer,
        inputDims,
      ),
    );

    await runStage("compose_rgb", (dispatch) =>
      dispatch(
        this.convert.composeRgb,
        this.device.createBindGroup({
          layout: this.convert.composeRgb.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.ycbcrBuffer } },
            { binding: 1, resource: { buffer: this.chromaBuffer } },
            { binding: 2, resource: { buffer: this.rgbBuffer } },
            { binding: 3, resource: { buffer: this.composeParams } },
          ],
        }),
        flatWorkgroups,
      ),
    );

    await runStage("n12", (dispatch) =>
      this.n12Resources.encode(
        dispatch,
        this.pool,
        this.nnPasses,
        this.rgbBuffer,
        this.n12Buffer,
        inputDims,
      ),
    );

    await runStage("present", (dispatch) =>
      dispatch(
        this.convert.present,
        this.device.createBindGroup({
          layout: this.convert.present.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.n12Buffer } },
            { binding: 1, resource: canvasView },
            { binding: 2, resource: { buffer: this.presentParams } },
          ],
        }),
        [Math.ceil((this.width * 2) / 8), Math.ceil((this.height * 2) / 8), 1],
      ),
    );

    const gpuTotalMs = STAGES.reduce((sum, id) => sum + stages[id].gpu_ms, 0);
    return {
      index,
      queue_wait_ms: round(queueWaitMs),
      gpu_total_ms: round(gpuTotalMs),
      wall_ms: round(Math.max(0, performance.now() - frameReadyPerfMs)),
      stages,
      peak_buffers_bytes: this.peakBufferBytes(),
      video_time_sec: round(videoTimeSec),
    };
  }

  destroy(): void {
    this.pool.destroy();
    this.chromaResources.destroy();
    this.n12Resources.destroy();
    this.markerSource.destroy();
    this.markerTarget.destroy();
    this.rgbaBuffer.destroy();
    this.ycbcrBuffer.destroy();
    this.chromaBuffer.destroy();
    this.rgbBuffer.destroy();
    this.n12Buffer.destroy();
    this.ycbcrParams.destroy();
    this.composeParams.destroy();
    this.presentParams.destroy();
  }
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
