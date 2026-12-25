/** WGSL conversion/presentation passes around the shared NN pass set (Q0, f32 only). */

import { PARAMS, PARAMS_BYTES, PARAMS_WGSL } from "../../../src/features/player/renderer/nn";

export function paramsBuffer(
  device: GPUDevice,
  width: number,
  height: number,
  channels = 0,
): GPUBuffer {
  const params = new ArrayBuffer(PARAMS_BYTES);
  const ints = new Uint32Array(params);
  ints[PARAMS.width] = width;
  ints[PARAMS.height] = height;
  ints[PARAMS.channels] = channels;
  const buffer = device.createBuffer({
    size: PARAMS_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, params);
  return buffer;
}

const RGB_TO_YCBCR_WGSL = `
@group(0) @binding(0) var<storage, read> rgba: array<u32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  let plane = params.width * params.height;
  if (i >= plane) { return; }
  let pixel = rgba[i];
  let r = f32(pixel & 255u) / 255.0;
  let g = f32((pixel >> 8u) & 255u) / 255.0;
  let b = f32((pixel >> 16u) & 255u) / 255.0;
  let y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let cb = clamp(0.5 + (b - y) / 1.8556, 0.0, 1.0);
  let cr = clamp(0.5 + (r - y) / 1.5748, 0.0, 1.0);
  out[i] = y;
  out[plane + i] = cb;
  out[2u * plane + i] = cr;
}
`;

const COMPOSE_RGB_WGSL = `
@group(0) @binding(0) var<storage, read> ycbcr: array<f32>;
@group(0) @binding(1) var<storage, read> chroma: array<f32>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@group(0) @binding(3) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  let plane = params.width * params.height;
  if (i >= plane) { return; }
  let y = ycbcr[i];
  let cb = chroma[i] - 0.5;
  let cr = chroma[plane + i] - 0.5;
  let r = clamp(y + 1.5748 * cr, 0.0, 1.0);
  let b = clamp(y + 1.8556 * cb, 0.0, 1.0);
  let g = clamp(y - 0.187324 * cb - 0.468124 * cr, 0.0, 1.0);
  out[i] = r;
  out[plane + i] = g;
  out[2u * plane + i] = b;
}
`;

const PRESENT_WGSL = `
@group(0) @binding(0) var<storage, read> src: array<f32>;
@group(0) @binding(1) var out: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let y = id.y;
  if (x >= params.width || y >= params.height) { return; }
  let plane = params.width * params.height;
  let i = y * params.width + x;
  textureStore(out, vec2<i32>(i32(x), i32(y)), vec4<f32>(src[i], src[plane + i], src[2u * plane + i], 1.0));
}
`;

export interface ConversionPipelines {
  rgbToYCbCr: GPUComputePipeline;
  composeRgb: GPUComputePipeline;
  present: GPUComputePipeline;
}

export function createConversionPipelines(device: GPUDevice): ConversionPipelines {
  const make = (code: string): GPUComputePipeline =>
    device.createComputePipeline({
      layout: "auto",
      compute: {
        module: device.createShaderModule({ code: PARAMS_WGSL + code }),
        entryPoint: "main",
      },
    });
  return {
    rgbToYCbCr: make(RGB_TO_YCBCR_WGSL),
    composeRgb: make(COMPOSE_RGB_WGSL),
    present: make(PRESENT_WGSL),
  };
}
