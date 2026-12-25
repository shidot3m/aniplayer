import type { NnLayer } from "./types";
import { NN_PASS_WGSL, type NnPassKind } from "./wgsl";

export const NN_PASS_ENTRY = "main";

/** One compute pipeline per pass kind; every layer of every model runs on this set. */
export type NnPassSet = Record<NnPassKind, GPUComputePipeline>;

export function createNnPasses(device: GPUDevice): NnPassSet {
  const build = (kind: NnPassKind): GPUComputePipeline => {
    const module = device.createShaderModule({ code: NN_PASS_WGSL[kind] });
    return device.createComputePipeline({
      layout: "auto",
      compute: { module, entryPoint: NN_PASS_ENTRY },
    });
  };
  return {
    conv: build("conv"),
    silu: build("silu"),
    add: build("add"),
    repeatChannels: build("repeatChannels"),
    depthToSpace: build("depthToSpace"),
    clip: build("clip"),
  };
}

/** The spatial shape a pass reads; channels are the only thing a graph fixes. */
export interface NnLayerDims {
  width: number;
  height: number;
  channels: number;
}

const MAX_WORKGROUPS = 65535;

function ceilDiv(value: number, divisor: number): number {
  return Math.ceil(value / divisor);
}

function flatWorkgroups(elements: number): [number, number, number] {
  // WGSL elementwise passes stride by MAX_WORKGROUPS * 64 until they cover the tensor.
  return [Math.min(ceilDiv(elements, 64), MAX_WORKGROUPS), 1, 1];
}

/**
 * The dispatch grid for one layer. Conv threads are one output pixel and channel each
 * (8x8 pixel tiles, z over output channels); every other pass is flat, 64 threads a
 * workgroup, capped at the WebGPU per-dimension limit. Depth-to-space keeps the element
 * count, so it sizes like an elementwise pass.
 */
export function workgroupsFor(layer: NnLayer, dims: NnLayerDims): [number, number, number] {
  switch (layer.op) {
    case "conv":
      return [ceilDiv(dims.width, 8), ceilDiv(dims.height, 8), layer.outChannels];
    case "silu":
    case "add":
    case "clip":
      return flatWorkgroups(dims.width * dims.height * dims.channels);
    case "repeatChannels":
      return flatWorkgroups(dims.width * dims.height * dims.channels * layer.factor);
    case "depthToSpace":
      return flatWorkgroups(dims.width * dims.height * dims.channels);
  }
}
