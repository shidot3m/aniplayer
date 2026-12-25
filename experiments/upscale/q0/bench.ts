/**
 * Browser driver of the Q0 Balanced bench. `run_bench.py` opens this page, waits for
 * `window.__q0bench` and samples nvidia-smi while the clip plays through the pipeline.
 */

import { type NnModel, parseNnGraph } from "../../../src/features/player/renderer/nn";
import { type FrameSample, Q0BalancedPipeline } from "./pipeline";

interface BenchReport {
  status: "ok" | "failed";
  route: string;
  input: { width: number; height: number };
  output: { width: number; height: number };
  clip: string;
  device: {
    features: string[];
    shaderF16: boolean;
    timestampQuery: boolean;
    adapter: Record<string, string>;
    limits: Record<string, number>;
  };
  timing_method: "queue-completion";
  args: { frames: number; warmup: number };
  cold_start_ms: number;
  cold_start_steps_ms: Record<string, number>;
  frame_count: number;
  frames: FrameSample[];
  output_probe: { non_blank: boolean; hash: string };
  error?: string;
}

declare global {
  interface Window {
    __q0bench?: BenchReport;
  }
}

const ROUTES: Record<string, { width: number; height: number }> = {
  "720p": { width: 1280, height: 720 },
  "1080p": { width: 1920, height: 1080 },
};

function params(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

async function fetchResponse(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

async function loadModel(id: string): Promise<NnModel> {
  const base = `/experiments/upscale/webgpu/generated/${id}`;
  const [graph, weights] = await Promise.all([
    fetchResponse(`${base}/graph.json`).then((r) => r.json()),
    fetchResponse(`${base}/weights.bin`).then((r) => r.arrayBuffer()),
  ]);
  return parseNnGraph(graph, new Float32Array(weights));
}

function nextVideoFrame(video: HTMLVideoElement): Promise<number> {
  return new Promise((resolve) => {
    if ("requestVideoFrameCallback" in video) {
      video.requestVideoFrameCallback(() => resolve(performance.now()));
    } else {
      requestAnimationFrame(() => resolve(performance.now()));
    }
  });
}

function fnv1a(bytes: ArrayLike<number>): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

async function outputProbe(
  canvas: HTMLCanvasElement,
): Promise<{ non_blank: boolean; hash: string }> {
  const bitmap = await createImageBitmap(canvas);
  const readback = document.createElement("canvas");
  readback.width = bitmap.width;
  readback.height = bitmap.height;
  const context = readback.getContext("2d");
  if (!context) throw new Error("no 2d context for output probe");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const sample = context.getImageData(
    0,
    0,
    Math.min(256, readback.width),
    Math.min(256, readback.height),
  ).data;
  const first = sample[0];
  let uniform = true;
  for (let i = 1; i < sample.length; i += 4) {
    if (sample[i] !== first || sample[i + 1] !== first || sample[i + 2] !== first) {
      uniform = false;
      break;
    }
  }
  return { non_blank: !uniform, hash: fnv1a(sample) };
}

async function main(): Promise<BenchReport> {
  const t0 = performance.now();
  const steps: Record<string, number> = {};
  const mark = (name: string, since: number): void => {
    steps[name] = Math.round((performance.now() - since) * 100) / 100;
  };

  const query = params();
  const route = query.get("route") ?? "720p";
  const dims = ROUTES[route];
  if (!dims) throw new Error(`unknown route ${route}`);
  const clip = query.get("clip") ?? "panorama-city";
  const videoSrc = query.get("video") ?? "";
  const warmup = Number.parseInt(query.get("warmup") ?? "3", 10);
  const frameCount = Number.parseInt(query.get("frames") ?? "30", 10);

  if (!navigator.gpu) throw new Error("this browser exposes no WebGPU");
  let step = performance.now();
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("no GPU adapter");
  mark("adapter", step);

  const supportsTimestamps = adapter.features.has("timestamp-query");
  // One 64-channel f32 plane at 1080p is 530 MiB, above the WebGPU default storage
  // binding (128 MiB) and buffer (256 MiB) limits; the adapter allows 2 GiB here.
  const requiredLimits: Record<string, number> = {
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
    maxBufferSize: adapter.limits.maxBufferSize,
  };
  step = performance.now();
  const device = await adapter.requestDevice({ requiredLimits });
  mark("device", step);
  const shaderF16 = device.features.has("shader-f16");
  const errors: string[] = [];
  device.addEventListener("uncapturederror", (event) => {
    errors.push((event as GPUUncapturedErrorEvent).error.message);
  });

  step = performance.now();
  const [chroma, n12] = await Promise.all([loadModel("artcnn-chroma"), loadModel("eranet-n12")]);
  mark("graphs_and_weights", step);

  const outputCanvas = document.getElementById("output") as HTMLCanvasElement;
  outputCanvas.width = dims.width * 2;
  outputCanvas.height = dims.height * 2;
  const context = outputCanvas.getContext("webgpu");
  if (!context) throw new Error("no WebGPU canvas context");
  context.configure({
    device,
    format: "rgba8unorm",
    alphaMode: "opaque",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.STORAGE_BINDING,
  });

  step = performance.now();
  const pipeline = new Q0BalancedPipeline(device, chroma, n12, dims.width, dims.height);
  mark("pipelines_and_buffers", step);

  const video = document.getElementById("clip") as HTMLVideoElement;
  video.src = videoSrc;
  step = performance.now();
  await new Promise<void>((resolve, reject) => {
    video.addEventListener("loadeddata", () => resolve(), { once: true });
    video.addEventListener("error", () => reject(new Error(`cannot load ${videoSrc}`)), {
      once: true,
    });
    video.load();
  });
  await video.play();
  mark("clip_load", step);

  const sourceCanvas = document.getElementById("source") as HTMLCanvasElement;
  sourceCanvas.width = dims.width;
  sourceCanvas.height = dims.height;
  const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
  if (!sourceContext) throw new Error("no 2d context for the clip frame");

  const drawFrame = (): Uint8Array => {
    sourceContext.drawImage(video, 0, 0, dims.width, dims.height);
    const image = sourceContext.getImageData(0, 0, dims.width, dims.height);
    return new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  };

  const runFrame = async (index: number): Promise<FrameSample> => {
    const readyMs = await nextVideoFrame(video);
    const rgba = drawFrame();
    const canvasView = context.getCurrentTexture().createView();
    return pipeline.runFrame(index, rgba, video.currentTime, readyMs, canvasView);
  };

  step = performance.now();
  await runFrame(0);
  const firstFrameMs = Math.round((performance.now() - step) * 100) / 100;
  steps.first_frame = firstFrameMs;
  const coldStartMs = Math.round((performance.now() - t0) * 100) / 100;

  for (let i = 0; i < warmup; i++) {
    await runFrame(-1 - i);
  }

  const frames: FrameSample[] = [];
  for (let i = 0; i < frameCount; i++) {
    frames.push(await runFrame(i));
  }

  const probe = await outputProbe(outputCanvas);
  await device.queue.onSubmittedWorkDone();
  if (errors.length > 0) {
    throw new Error(`WebGPU validation errors (${errors.length}): ${errors[0].slice(0, 600)}`);
  }
  video.pause();
  pipeline.destroy();
  device.destroy();

  return {
    status: "ok",
    route,
    input: { width: dims.width, height: dims.height },
    output: { width: dims.width * 2, height: dims.height * 2 },
    clip,
    device: {
      features: Array.from(device.features),
      shaderF16,
      timestampQuery: supportsTimestamps,
      adapter: {
        vendor: adapter.info?.vendor ?? "",
        architecture: adapter.info?.architecture ?? "",
        description: adapter.info?.description ?? "",
      },
      limits: requiredLimits,
    },
    timing_method: "queue-completion",
    args: { frames: frameCount, warmup },
    cold_start_ms: coldStartMs,
    cold_start_steps_ms: steps,
    frame_count: frames.length,
    frames,
    output_probe: probe,
  };
}

main()
  .then((report) => {
    window.__q0bench = report;
  })
  .catch((error: unknown) => {
    const query = params();
    window.__q0bench = {
      status: "failed",
      route: query.get("route") ?? "720p",
      input: { width: 0, height: 0 },
      output: { width: 0, height: 0 },
      clip: query.get("clip") ?? "",
      device: {
        features: [],
        shaderF16: false,
        timestampQuery: false,
        adapter: {},
        limits: {},
      },
      timing_method: "queue-completion",
      args: { frames: 0, warmup: 0 },
      cold_start_ms: 0,
      cold_start_steps_ms: {},
      frame_count: 0,
      frames: [],
      output_probe: { non_blank: false, hash: "" },
      error: error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error),
    };
  });
