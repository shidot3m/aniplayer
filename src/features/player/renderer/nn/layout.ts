import type { NnLayerDims } from "./passes";
import type { NnLayer } from "./types";

/** 4 u32 + 4 f32, so the uniform block is a multiple of 16 bytes. */
export const PARAMS_BYTES = 32;

/** Index of each field in the uniform block, mirroring the WGSL Params struct. */
export const PARAMS = {
  width: 0,
  height: 1,
  channels: 2,
  outChannels: 3,
  scale: 4,
  low: 5,
  high: 6,
} as const;

/**
 * Slot buffers keyed by byte size: a slot's buffer is recycled for the next slot of the
 * same size once the last layer that reads it has been recorded. Whole-frame buffers are
 * megabytes each, and a graph has far more slots than live tensors.
 */
export class SlotPool {
  private readonly free = new Map<number, GPUBuffer[]>();
  private readonly all: GPUBuffer[] = [];
  private liveBytes = 0;
  peakLiveBytes = 0;

  constructor(private readonly device: GPUDevice) {}

  acquire(size: number): GPUBuffer {
    const reused = this.free.get(size)?.pop();
    if (reused) {
      this.trackLive(size);
      return reused;
    }
    const buffer = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    });
    this.all.push(buffer);
    this.trackLive(size);
    return buffer;
  }

  release(buffer: GPUBuffer): void {
    this.liveBytes -= buffer.size;
    const list = this.free.get(buffer.size) ?? [];
    list.push(buffer);
    this.free.set(buffer.size, list);
  }

  byteSize(): number {
    return this.all.reduce((sum, buffer) => sum + buffer.size, 0);
  }

  destroy(): void {
    for (const buffer of this.all) buffer.destroy();
    this.all.length = 0;
    this.free.clear();
    this.liveBytes = 0;
  }

  private trackLive(size: number): void {
    this.liveBytes += size;
    if (this.liveBytes > this.peakLiveBytes) this.peakLiveBytes = this.liveBytes;
  }
}

export function outputDims(layer: NnLayer, input: NnLayerDims): NnLayerDims {
  switch (layer.op) {
    case "conv":
      return { channels: layer.outChannels, width: input.width, height: input.height };
    case "silu":
    case "add":
    case "clip":
      return input;
    case "repeatChannels":
      return { channels: input.channels * layer.factor, width: input.width, height: input.height };
    case "depthToSpace": {
      const folded = layer.blockSize * layer.blockSize;
      return {
        channels: input.channels / folded,
        width: input.width * layer.blockSize,
        height: input.height * layer.blockSize,
      };
    }
  }
}

export function consumedSlots(layer: NnLayer): number[] {
  return layer.op === "add" ? [layer.input, layer.other] : [layer.input];
}

export function paramsFor(layer: NnLayer, input: NnLayerDims): ArrayBuffer {
  const params = new ArrayBuffer(PARAMS_BYTES);
  const ints = new Uint32Array(params);
  const floats = new Float32Array(params);
  ints[PARAMS.width] = input.width;
  ints[PARAMS.height] = input.height;
  ints[PARAMS.channels] = input.channels;
  switch (layer.op) {
    case "conv":
      ints[PARAMS.outChannels] = layer.outChannels;
      break;
    case "repeatChannels":
      ints[PARAMS.outChannels] = input.channels * layer.factor;
      floats[PARAMS.scale] = layer.factor;
      break;
    case "depthToSpace":
      ints[PARAMS.outChannels] = input.channels / (layer.blockSize * layer.blockSize);
      floats[PARAMS.scale] = layer.blockSize;
      break;
    case "clip":
      floats[PARAMS.low] = layer.min;
      floats[PARAMS.high] = layer.max;
      break;
    case "silu":
    case "add":
      break;
  }
  return params;
}
