import { describe, expect, it } from "vitest";
import { workgroupsFor } from "@/features/player/renderer/nn/passes";
import type { NnLayer } from "@/features/player/renderer/nn/types";
import { NN_PASS_WGSL } from "@/features/player/renderer/nn/wgsl";

const DIMS = { width: 90, height: 20, channels: 3 };

function layer(overrides: Record<string, unknown>): NnLayer {
  return { input: 0, output: 1, ...overrides } as NnLayer;
}

describe("NN pass set", () => {
  it("computes every pass in f32, so Q0 does not need shader-f16", () => {
    for (const [kind, source] of Object.entries(NN_PASS_WGSL)) {
      expect(source, kind).not.toMatch(/\bf16\b|enable f16/);
      expect(source, kind).toContain("@compute");
      expect(source, kind).toContain("fn main(");
    }
    expect(Object.keys(NN_PASS_WGSL)).toHaveLength(6);
  });

  it("sizes each dispatch from the shape the layer reads", () => {
    expect(workgroupsFor(layer({ op: "conv", inChannels: 3, outChannels: 12 }), DIMS)).toEqual([
      12, 3, 12,
    ]);
    expect(workgroupsFor(layer({ op: "silu" }), DIMS)).toEqual([85, 1, 1]);
    expect(workgroupsFor(layer({ op: "clip", min: 0, max: 1 }), DIMS)).toEqual([85, 1, 1]);
    expect(workgroupsFor(layer({ op: "repeatChannels", factor: 4 }), DIMS)).toEqual([338, 1, 1]);
    expect(
      workgroupsFor(layer({ op: "depthToSpace", blockSize: 2 }), { ...DIMS, channels: 4 }),
    ).toEqual([113, 1, 1]);
  });
});
