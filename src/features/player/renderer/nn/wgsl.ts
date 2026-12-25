/**
 * The one WGSL pass set every NN upscale model runs on.
 *
 * Each pass is a compute shader over NCHW float planes: `params.width` and `params.height`
 * are always the dimensions of the tensor being read, so an elementwise pass and a
 * depth-to-space share the same convention. Everything is f32; there is no f16 path, which
 * is what makes the Q0 profile compute the same without the shader-f16 feature.
 * Elementwise passes stride through the tensor in steps of 65535 workgroups x 64 threads,
 * so full-size frames stay inside the WebGPU per-dimension workgroup limit.
 */

/** One dispatch covers at most 65535 * 64 elements; longer tensors loop by this stride. */
const STRIDE = "65535u * 64u";

/** Uniform block shared by every pass; ops use the fields their pass documents. */
export const PARAMS_WGSL = `
struct Params {
  width: u32,
  height: u32,
  channels: u32,
  outChannels: u32,
  // The op's one numeric knob: the channel factor of repeatChannels, the block of
  // depthToSpace; unused by conv, silu and add.
  scale: f32,
  // The clamp bounds of clip; unused by every other pass.
  low: f32,
  high: f32,
  pad: f32,
};
`;

/** 3x3 cross-correlation, stride 1, pad 1, one output channel per z index. */
const CONV = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read> weights: array<f32>;
@group(0) @binding(2) var<storage, read> bias: array<f32>;
@group(0) @binding(3) var<storage, read_write> output: array<f32>;
@group(0) @binding(4) var<uniform> params: Params;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let y = id.y;
  let oc = id.z;
  let w = params.width;
  let h = params.height;
  if (x >= w || y >= h || oc >= params.outChannels) {
    return;
  }
  let plane = w * h;
  var acc = bias[oc];
  for (var ic: u32 = 0u; ic < params.channels; ic = ic + 1u) {
    for (var ky: u32 = 0u; ky < 3u; ky = ky + 1u) {
      let iy = i32(y) + i32(ky) - 1;
      if (iy < 0 || iy >= i32(h)) {
        continue;
      }
      for (var kx: u32 = 0u; kx < 3u; kx = kx + 1u) {
        let ix = i32(x) + i32(kx) - 1;
        if (ix < 0 || ix >= i32(w)) {
          continue;
        }
        let v = input[ic * plane + u32(iy) * w + u32(ix)];
        let k = (oc * params.channels + ic) * 9u + ky * 3u + kx;
        acc = acc + v * weights[k];
      }
    }
  }
  output[oc * plane + y * w + x] = acc;
}
`;

/** SiLU: x * sigmoid(x), elementwise over the whole tensor. */
const SILU = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let total = params.width * params.height * params.channels;
  let stride = ${STRIDE};
  for (var i = id.x; i < total; i = i + stride) {
    let x = input[i];
    output[i] = x / (1.0 + exp(-x));
  }
}
`;

/** Residual sum of two same-shaped tensors. */
const ADD = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read> other: array<f32>;
@group(0) @binding(2) var<storage, read_write> output: array<f32>;
@group(0) @binding(3) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let total = params.width * params.height * params.channels;
  let stride = ${STRIDE};
  for (var i = id.x; i < total; i = i + stride) {
    output[i] = input[i] + other[i];
  }
}
`;

/** Expands every channel into `aux` consecutive channels, the pixel-unshuffle inverse. */
const REPEAT_CHANNELS = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let plane = params.width * params.height;
  let total = plane * params.outChannels;
  let stride = ${STRIDE};
  let factor = u32(params.scale);
  for (var i = id.x; i < total; i = i + stride) {
    let channel = i / plane;
    output[i] = input[(channel / factor) * plane + (i % plane)];
  }
}
`;

/** ONNX DepthToSpace in CRD order: out[c, bh + dy, bw + dx] = in[c*b*b + dy*b + dx, h, w]. */
const DEPTH_TO_SPACE = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let block = u32(params.scale);
  let w_in = params.width;
  let h_in = params.height;
  let w_out = w_in * block;
  let h_out = h_in * block;
  let total = w_out * h_out * params.outChannels;
  let stride = ${STRIDE};
  for (var i = id.x; i < total; i = i + stride) {
    let x = i % w_out;
    let y = (i / w_out) % h_out;
    let c = i / (w_out * h_out);
    let dx = x % block;
    let dy = y % block;
    let in_channel = c * block * block + dy * block + dx;
    output[i] = input[in_channel * (w_in * h_in) + (y / block) * w_in + (x / block)];
  }
}
`;

/** Elementwise clamp to [aux, aux2]. */
const CLIP = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let total = params.width * params.height * params.channels;
  let stride = ${STRIDE};
  for (var i = id.x; i < total; i = i + stride) {
    output[i] = clamp(input[i], params.low, params.high);
  }
}
`;

export const NN_PASS_WGSL = {
  conv: PARAMS_WGSL + CONV,
  silu: PARAMS_WGSL + SILU,
  add: PARAMS_WGSL + ADD,
  repeatChannels: PARAMS_WGSL + REPEAT_CHANNELS,
  depthToSpace: PARAMS_WGSL + DEPTH_TO_SPACE,
  clip: PARAMS_WGSL + CLIP,
} as const;

/** Every layer op is a pass, so the pass names are the layer names. */
export type NnPassKind = keyof typeof NN_PASS_WGSL;
