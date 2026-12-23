import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NnRunner } from "@/features/player/renderer/nn/runner";
import type { NnModel } from "@/features/player/renderer/nn/types";

interface FakeBuffer {
  size: number;
  destroyed: boolean;
  destroy(): void;
  mapAsync(mode: number): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
}

interface FakeBindGroup {
  entries: { binding: number; resource: unknown }[];
}

interface FakeGpu {
  modules: string[];
  dispatches: { pipeline: number; workgroups: number[] }[];
  bindGroups: FakeBindGroup[];
  device: GPUDevice;
}

function installGpu(): FakeGpu {
  const gpu = {
    modules: [] as string[],
    dispatches: [] as { pipeline: number; workgroups: number[] }[],
    bindGroups: [] as FakeBindGroup[],
  };
  let currentPipeline = -1;

  const device = {
    createShaderModule: ({ code }: { code: string }) => {
      gpu.modules.push(code);
      return { code };
    },
    createComputePipeline: ({ compute }: { compute: { module: { code: string } } }) => {
      const index = gpu.modules.indexOf(compute.module.code);
      return { getBindGroupLayout: () => ({}), index };
    },
    createBuffer: ({ size }: { size: number }): FakeBuffer => {
      const buffer: FakeBuffer = {
        size,
        destroyed: false,
        destroy() {
          buffer.destroyed = true;
        },
        mapAsync: async () => {},
        getMappedRange: () => new Float32Array(size / 4).fill(2.5).buffer,
        unmap: () => {},
      };
      return buffer;
    },
    createBindGroup: ({ entries }: { entries: FakeBindGroup["entries"] }) => {
      const group = { entries };
      gpu.bindGroups.push(group);
      return group;
    },
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline: (pipeline: { index: number }) => {
          currentPipeline = pipeline.index;
        },
        setBindGroup: () => {},
        dispatchWorkgroups: (x: number, y = 1, z = 1) => {
          gpu.dispatches.push({ pipeline: currentPipeline, workgroups: [x, y, z] });
        },
        end: () => {},
      }),
      copyBufferToBuffer: () => {},
      finish: () => ({}),
    }),
    queue: { writeBuffer: () => {}, submit: () => {} },
  };

  return { ...gpu, device: device as unknown as GPUDevice };
}
function conv(inChannels: number, outChannels: number, input: number, output: number) {
  return {
    op: "conv" as const,
    input,
    output,
    inChannels,
    outChannels,
    weights: new Float32Array(inChannels * outChannels * 9),
    bias: new Float32Array(outChannels),
  };
}

/** conv -> silu -> conv -> silu, every slot four channels so the pool can recycle. */
function chain(): NnModel {
  return {
    id: "chain",
    inputChannels: 4,
    outputChannels: 4,
    output: 4,
    slots: 5,
    channels: [4, 4, 4, 4, 4],
    layers: [
      conv(4, 4, 0, 1),
      { op: "silu", input: 1, output: 2 },
      conv(4, 4, 2, 3),
      { op: "silu", input: 3, output: 4 },
    ],
  };
}

/** conv -> clip: a second shape of graph over the same pass set. */
function tail(): NnModel {
  return {
    id: "tail",
    inputChannels: 3,
    outputChannels: 2,
    output: 2,
    slots: 3,
    channels: [3, 16, 2],
    layers: [conv(3, 16, 0, 1), { op: "clip", input: 1, output: 2, min: 0, max: 1 }],
  };
}

function frame(channels: number, width: number, height: number) {
  return { width, height, data: new Float32Array(channels * width * height) };
}

describe("NN pass runner", () => {
  let gpu: FakeGpu;

  beforeEach(() => {
    vi.stubGlobal("GPUBufferUsage", {
      STORAGE: 1,
      COPY_SRC: 2,
      COPY_DST: 4,
      UNIFORM: 8,
      MAP_READ: 16,
    });
    vi.stubGlobal("GPUMapMode", { READ: 1 });
    gpu = installGpu();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("dispatches one pass per layer with the workgroups the layer's shape needs", async () => {
    const runner = new NnRunner(gpu.device);
    await runner.run(chain(), frame(4, 16, 8));

    expect(gpu.dispatches.map((dispatch) => dispatch.workgroups)).toEqual([
      [2, 1, 4],
      [8, 1, 1],
      [2, 1, 4],
      [8, 1, 1],
    ]);
  });

  it("creates each pass once and shares it across models", async () => {
    const runner = new NnRunner(gpu.device);
    await runner.run(chain(), frame(4, 16, 8));
    await runner.run(tail(), frame(3, 16, 8));

    expect(gpu.modules).toHaveLength(6);
    const firstRun = gpu.dispatches.slice(0, 4).map((dispatch) => dispatch.pipeline);
    const secondRun = gpu.dispatches.slice(4).map((dispatch) => dispatch.pipeline);
    expect(firstRun[0]).toBe(firstRun[2]);
    expect(firstRun[1]).toBe(firstRun[3]);
    expect(secondRun[0]).toBe(firstRun[0]);
    expect(secondRun[1]).not.toBe(firstRun[1]);
  });

  it("reads the output slot back as the frame the caller receives", async () => {
    const runner = new NnRunner(gpu.device);
    const result = await runner.run(chain(), frame(4, 16, 8));

    expect(result.width).toBe(16);
    expect(result.height).toBe(8);
    expect(result.channels).toBe(4);
    expect(result.data).toHaveLength(4 * 16 * 8);
    expect(result.data[0]).toBe(2.5);
  });

  it("recycles a slot buffer after its last consumer ran", async () => {
    const runner = new NnRunner(gpu.device);
    await runner.run(chain(), frame(4, 16, 8));

    const convBindings = [0, 2].map(
      (group) =>
        (
          gpu.bindGroups[group].entries.find((entry) => entry.binding === 3)?.resource as {
            buffer: unknown;
          }
        )?.buffer,
    );
    expect(convBindings[0]).toBeDefined();
    expect(convBindings[0]).toBe(convBindings[1]);
  });

  it("rejects a frame that does not fill the input channels", async () => {
    const runner = new NnRunner(gpu.device);
    await expect(runner.run(chain(), frame(3, 16, 8))).rejects.toThrow(/frame/);
  });
});
