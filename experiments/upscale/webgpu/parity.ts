/**
 * Browser side of the WebGPU parity run: executes every compiled model through the app's
 * NN pass runner on a real GPU device and hashes the Anime4K A+A output for the golden
 * comparison. `run_parity.py` drives this page and reads `window.__parity`.
 */

import { ModeAA } from "anime4k-webgpu";
import { NnRunner, parseNnGraph } from "../../../src/features/player/renderer/nn";

interface ModelMeta {
  id: string;
  width: number;
  height: number;
  inputChannels: number;
  outputChannels: number;
  tolerance: { max_abs: number; p99: number };
}

interface ModelReport {
  id: string;
  pass: boolean;
  maxAbs: number;
  p99: number;
  tolerance: { max_abs: number; p99: number };
  output: { width: number; height: number; channels: number };
}

interface Anime4kReport {
  hash: string;
  repeatHash: string;
  displayHash: string;
  displayRepeatHash: string;
  format: string;
  width: number;
  height: number;
}

interface ParityReport {
  status: "ok" | "failed";
  features: string[];
  shaderF16: boolean;
  models: ModelReport[];
  anime4k: Anime4kReport | null;
  error?: string;
}

declare global {
  interface Window {
    __parity?: ParityReport;
  }
}

const ANIME4K_WIDTH = 160;
const ANIME4K_HEIGHT = 90;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** max-abs and the 99th percentile with numpy's linear interpolation, in float64. */
function errorMetrics(
  reference: Float32Array,
  candidate: Float32Array,
): {
  maxAbs: number;
  p99: number;
} {
  if (reference.length !== candidate.length) {
    throw new Error(`shape mismatch: ${reference.length} vs ${candidate.length}`);
  }
  const errors = new Float64Array(reference.length);
  let maxAbs = 0;
  for (let index = 0; index < reference.length; index++) {
    const error = Math.abs(reference[index] - candidate[index]);
    errors[index] = error;
    if (error > maxAbs) maxAbs = error;
  }
  errors.sort();
  const position = (errors.length - 1) * 0.99;
  const lower = Math.floor(position);
  const fraction = position - lower;
  const p99 =
    lower + 1 < errors.length
      ? errors[lower] * (1 - fraction) + errors[lower + 1] * fraction
      : errors[lower];
  return { maxAbs, p99 };
}

function fnv1a(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function bytesPerTexel(format: GPUTextureFormat): number {
  switch (format) {
    case "rgba16float":
      return 8;
    case "rgba8unorm":
    case "bgra8unorm":
      return 4;
    case "rgba32float":
      return 16;
    case "r16float":
      return 2;
    default:
      throw new Error(`cannot read back ${format}`);
  }
}

async function readTexture(device: GPUDevice, texture: GPUTexture): Promise<Uint8Array> {
  const bytesPerRow = Math.ceil((texture.width * bytesPerTexel(texture.format)) / 256) * 256;
  const buffer = device.createBuffer({
    size: bytesPerRow * texture.height,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [
    texture.width,
    texture.height,
    1,
  ]);
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
  buffer.unmap();
  buffer.destroy();
  return bytes;
}

/** The deterministic frame the golden run sees: gradient, checkerboard, seeded noise. */
function paintFrame(image: ImageData): void {
  const { width, height, data } = image;
  let noise = 0x2545f491;
  const next = (): number => {
    noise ^= noise << 13;
    noise ^= noise >>> 17;
    noise ^= noise << 5;
    return ((noise >>> 0) % 1000) / 1000;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4;
      data[index] = Math.round(((y / (height - 1) + x / (width - 1)) / 2) * 255);
      data[index + 1] = ((y >> 2) + (x >> 2)) % 2 === 0 ? 0 : 255;
      data[index + 2] = Math.round(next() * 255);
      data[index + 3] = 255;
    }
  }
}

async function anime4kGolden(device: GPUDevice): Promise<Anime4kReport> {
  const canvas = document.createElement("canvas");
  canvas.width = ANIME4K_WIDTH;
  canvas.height = ANIME4K_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2d context for the golden frame");
  const image = context.createImageData(ANIME4K_WIDTH, ANIME4K_HEIGHT);
  paintFrame(image);
  context.putImageData(image, 0, 0);

  const inputTexture = device.createTexture({
    size: [ANIME4K_WIDTH, ANIME4K_HEIGHT, 1],
    format: "rgba16float",
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: canvas }, { texture: inputTexture }, [
    ANIME4K_WIDTH,
    ANIME4K_HEIGHT,
    1,
  ]);

  const pipeline = new ModeAA({
    device,
    inputTexture,
    nativeDimensions: { width: ANIME4K_WIDTH, height: ANIME4K_HEIGHT },
    targetDimensions: { width: ANIME4K_WIDTH * 2, height: ANIME4K_HEIGHT * 2 },
  });
  const encoder = device.createCommandEncoder();
  pipeline.pass(encoder);
  const output = pipeline.getOutputTexture();
  device.queue.submit([encoder.finish()]);

  const bytes = await readTexture(device, output);
  inputTexture.destroy();
  return {
    hash: fnv1a(bytes),
    repeatHash: "",
    displayHash: "",
    displayRepeatHash: "",
    format: output.format,
    width: output.width,
    height: output.height,
  };
}

/**
 * The same A+A frame through the app's Anime4kRenderer and out of its canvas: the golden
 * for the full display path, preset resolution and quad included, not just the shader.
 * A canvas stands in for the video element - the renderer only copies it as an image
 * source and reads its dimensions and readiness.
 */
async function anime4kDisplayHash(): Promise<string> {
  const { Anime4kRenderer } = await import("../../../src/features/player/renderer/anime4kRenderer");
  const source = document.createElement("canvas");
  source.width = ANIME4K_WIDTH;
  source.height = ANIME4K_HEIGHT;
  const context = source.getContext("2d");
  if (!context) throw new Error("no 2d context for the golden frame");
  const image = context.createImageData(ANIME4K_WIDTH, ANIME4K_HEIGHT);
  paintFrame(image);
  context.putImageData(image, 0, 0);
  Object.defineProperties(source, {
    readyState: { get: () => HTMLMediaElement.HAVE_CURRENT_DATA },
    videoWidth: { get: () => ANIME4K_WIDTH },
    videoHeight: { get: () => ANIME4K_HEIGHT },
    paused: { get: () => true },
  });

  const target = document.createElement("canvas");
  const renderer = new Anime4kRenderer(
    source as unknown as HTMLVideoElement,
    target,
    "Mode A+A (HQ)",
  );
  await renderer.start();
  try {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const bitmap = await createImageBitmap(target);
    const readback = document.createElement("canvas");
    readback.width = bitmap.width;
    readback.height = bitmap.height;
    const readContext = readback.getContext("2d");
    if (!readContext) throw new Error("no 2d context for the canvas readback");
    readContext.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = readContext.getImageData(0, 0, readback.width, readback.height).data;
    const first = pixels[0];
    if (pixels.every((value) => value === first)) {
      throw new Error("the Anime4K canvas snapshot is blank");
    }
    return fnv1a(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
  } finally {
    renderer.stop();
  }
}

async function runModels(runner: NnRunner): Promise<ModelReport[]> {
  const index = await fetchJson<{ models: { id: string }[] }>("generated/index.json");
  if (index.models.length === 0) {
    throw new Error("generated/index.json lists no models; run compile_models.py");
  }
  const reports: ModelReport[] = [];
  for (const entry of index.models) {
    const base = `generated/${entry.id}`;
    const [meta, graph, weights, input, oracle] = await Promise.all([
      fetchJson<ModelMeta>(`${base}/meta.json`),
      fetchJson<unknown>(`${base}/graph.json`),
      fetchBytes(`${base}/weights.bin`),
      fetchBytes(`${base}/input.bin`),
      fetchBytes(`${base}/oracle.bin`),
    ]);

    const model = parseNnGraph(graph, new Float32Array(weights));
    const result = await runner.run(model, {
      width: meta.width,
      height: meta.height,
      data: new Float32Array(input),
    });
    const metrics = errorMetrics(new Float32Array(oracle), result.data);
    reports.push({
      id: entry.id,
      pass: metrics.maxAbs <= meta.tolerance.max_abs && metrics.p99 <= meta.tolerance.p99,
      maxAbs: metrics.maxAbs,
      p99: metrics.p99,
      tolerance: meta.tolerance,
      output: { width: result.width, height: result.height, channels: result.channels },
    });
  }
  return reports;
}

async function main(): Promise<ParityReport> {
  if (!navigator.gpu) throw new Error("this browser exposes no WebGPU");
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("no GPU adapter");
  // No required features: the Q0 run must work with whatever the adapter gives by
  // default, in particular without shader-f16.
  const device = await adapter.requestDevice();
  const features = Array.from(device.features);
  const shaderF16 = device.features.has("shader-f16");
  const runner = new NnRunner(device);

  const models = await runModels(runner);
  const first = await anime4kGolden(device);
  const second = await anime4kGolden(device);
  first.repeatHash = second.hash;
  first.displayHash = await anime4kDisplayHash();
  first.displayRepeatHash = await anime4kDisplayHash();
  device.destroy();

  const pass =
    models.every((model) => model.pass) &&
    first.hash === first.repeatHash &&
    first.displayHash === first.displayRepeatHash;
  return {
    status: pass ? "ok" : "failed",
    features,
    shaderF16,
    models,
    anime4k: first,
  };
}

main()
  .then((report) => {
    window.__parity = report;
  })
  .catch((error: unknown) => {
    window.__parity = {
      status: "failed",
      features: [],
      shaderF16: false,
      models: [],
      anime4k: null,
      error: error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error),
    };
  });
