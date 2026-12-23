import { describe, expect, it } from "vitest";
import { NnModelError, parseNnGraph } from "@/features/player/renderer/nn/model";

/** 36 conv weights + 4 bias + 36 conv weights + 1 bias, in one flat weights tensor. */
const WEIGHTS = new Float32Array(77).map((_, index) => index / 8);

function graph(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: "aniplayer.nn-graph/1",
    id: "tiny",
    inputChannels: 1,
    outputChannels: 1,
    output: 8,
    slots: 9,
    layers: [
      {
        op: "conv",
        input: 0,
        output: 1,
        inChannels: 1,
        outChannels: 4,
        weights: { offset: 0, length: 36 },
        bias: { offset: 36, length: 4 },
      },
      { op: "silu", input: 1, output: 2 },
      { op: "repeatChannels", input: 2, output: 3, factor: 4 },
      { op: "repeatChannels", input: 2, output: 4, factor: 4 },
      { op: "add", input: 3, other: 4, output: 5 },
      { op: "depthToSpace", input: 5, output: 6, blockSize: 2 },
      { op: "clip", input: 6, output: 7, min: 0, max: 1 },
      {
        op: "conv",
        input: 7,
        output: 8,
        inChannels: 4,
        outChannels: 1,
        weights: { offset: 40, length: 36 },
        bias: { offset: 76, length: 1 },
      },
    ],
    ...overrides,
  };
}

function layersOf(spec: Record<string, unknown>): Record<string, unknown>[] {
  return spec.layers as Record<string, unknown>[];
}

describe("NN graph parsing", () => {
  it("resolves every layer and the channel count of every slot", () => {
    const model = parseNnGraph(graph(), WEIGHTS);

    expect(model.id).toBe("tiny");
    expect(model.layers).toHaveLength(8);
    expect(model.channels).toEqual([1, 4, 4, 16, 16, 16, 4, 4, 1]);
    expect(model.output).toBe(8);

    const first = model.layers[0];
    expect(first.op).toBe("conv");
    if (first.op !== "conv") throw new Error("expected a conv");
    expect(Array.from(first.weights)).toEqual(Array.from(WEIGHTS.subarray(0, 36)));
    expect(Array.from(first.bias)).toEqual(Array.from(WEIGHTS.subarray(36, 40)));
  });

  it("rejects a schema it does not know", () => {
    expect(() => parseNnGraph(graph({ schema: "aniplayer.nn-graph/2" }), WEIGHTS)).toThrow(
      NnModelError,
    );
    expect(() => parseNnGraph(graph({ schema: "aniplayer.nn-graph/2" }), WEIGHTS)).toThrow(
      /schema/,
    );
  });

  it("rejects a weight reference past the end of the container", () => {
    const broken = graph();
    layersOf(broken)[7] = { ...layersOf(broken)[7], bias: { offset: 76, length: 2 } };
    expect(() => parseNnGraph(broken, WEIGHTS)).toThrow(/bias/);
  });

  it("rejects a conv whose weights do not fill in*out*9", () => {
    const broken = graph();
    layersOf(broken)[0] = { ...layersOf(broken)[0], weights: { offset: 0, length: 35 } };
    expect(() => parseNnGraph(broken, WEIGHTS)).toThrow(/weights/);
  });

  it("rejects an add whose operands disagree on channels", () => {
    const broken = graph();
    layersOf(broken)[4] = { op: "add", input: 3, other: 2, output: 5 };
    expect(() => parseNnGraph(broken, WEIGHTS)).toThrow(/add/);
  });

  it("rejects a depth-to-space whose channels are not a multiple of the block square", () => {
    const broken = graph();
    layersOf(broken)[5] = { op: "depthToSpace", input: 5, output: 6, blockSize: 3 };
    expect(() => parseNnGraph(broken, WEIGHTS)).toThrow(/depthToSpace/);
  });

  it("rejects a graph whose output slot does not carry the declared channels", () => {
    expect(() => parseNnGraph(graph({ outputChannels: 3 }), WEIGHTS)).toThrow(/outputChannels/);
  });

  it("rejects a slot written twice or read before it is written", () => {
    const twice = graph();
    layersOf(twice)[1] = { op: "silu", input: 1, output: 1 };
    expect(() => parseNnGraph(twice, WEIGHTS)).toThrow(/slot 1/);

    const early = graph();
    layersOf(early)[0] = { ...layersOf(early)[0], input: 3 };
    expect(() => parseNnGraph(early, WEIGHTS)).toThrow(/slot 3/);
  });
});
