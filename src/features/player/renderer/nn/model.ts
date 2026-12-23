import type { NnLayer, NnModel } from "./types";

/** The wire format of one model graph, written by the upscale model stand. */
export const NN_GRAPH_SCHEMA = "aniplayer.nn-graph/1";

/** A graph or weights container that cannot describe a runnable model. */
export class NnModelError extends Error {}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new NnModelError(`${what} must be an object`);
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, what: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new NnModelError(`${what} must be an integer >= ${min}`);
  }
  return value;
}

function finite(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new NnModelError(`${what} must be a finite number`);
  }
  return value;
}

/**
 * One tensor inside the flat weights container. The container is a Float32Array; a
 * reference is an offset and a length in floats, so a graph can share one upload.
 */
function tensor(weights: Float32Array, value: unknown, what: string): Float32Array {
  const ref = record(value, what);
  const offset = integer(ref.offset, `${what} offset`);
  const length = integer(ref.length, `${what} length`, 1);
  if (offset + length > weights.length) {
    throw new NnModelError(`${what} runs past the end of the weights container`);
  }
  return weights.subarray(offset, offset + length);
}

/**
 * Validates one serialized graph and resolves it against its weights container.
 *
 * The parser is also the channel checker: every layer's declared channels must agree
 * with what earlier layers wrote, every slot is written once, and nothing is read
 * before its producer ran. A graph that fails any of that would run to garbage on the
 * GPU instead of failing here.
 */
export function parseNnGraph(raw: unknown, weights: Float32Array): NnModel {
  const spec = record(raw, "NN graph");
  if (spec.schema !== NN_GRAPH_SCHEMA) {
    throw new NnModelError(`NN graph schema must be ${NN_GRAPH_SCHEMA}`);
  }
  if (typeof spec.id !== "string" || spec.id.length === 0) {
    throw new NnModelError("NN graph id must be a non-empty string");
  }
  const inputChannels = integer(spec.inputChannels, "inputChannels", 1);
  const outputChannels = integer(spec.outputChannels, "outputChannels", 1);
  const slots = integer(spec.slots, "slots", 2);
  if (!Array.isArray(spec.layers) || spec.layers.length === 0) {
    throw new NnModelError("NN graph layers must be a non-empty array");
  }

  const channels = new Array<number>(slots).fill(0);
  channels[0] = inputChannels;

  function slot(value: unknown, what: string): number {
    const index = integer(value, what);
    if (index >= slots) {
      throw new NnModelError(`${what} names slot ${index}, outside 0..${slots - 1}`);
    }
    return index;
  }

  function read(what: string, index: number): number {
    const carried = channels[index] ?? 0;
    if (carried === 0) {
      throw new NnModelError(`${what} reads slot ${index} before it is written`);
    }
    return carried;
  }

  function write(index: number, carried: number): void {
    if (channels[index] !== 0) {
      throw new NnModelError(`slot ${index} is written twice`);
    }
    channels[index] = carried;
  }

  const layers = spec.layers.map((value, index): NnLayer => {
    const layer = record(value, `layer ${index}`);
    switch (layer.op) {
      case "conv": {
        const input = slot(layer.input, `layer ${index} conv input`);
        const output = slot(layer.output, `layer ${index} conv output`);
        const inChannels = read(`layer ${index} conv`, input);
        const declaredIn = integer(layer.inChannels, `layer ${index} conv inChannels`, 1);
        if (declaredIn !== inChannels) {
          throw new NnModelError(
            `layer ${index} conv expects ${declaredIn} input channels but slot ${input} carries ${inChannels}`,
          );
        }
        const outChannels = integer(layer.outChannels, `layer ${index} conv outChannels`, 1);
        const kernel = tensor(weights, layer.weights, `layer ${index} conv weights`);
        if (kernel.length !== inChannels * outChannels * 9) {
          throw new NnModelError(
            `layer ${index} conv weights have ${kernel.length} values, expected ${inChannels * outChannels * 9}`,
          );
        }
        const bias = tensor(weights, layer.bias, `layer ${index} conv bias`);
        if (bias.length !== outChannels) {
          throw new NnModelError(
            `layer ${index} conv bias has ${bias.length} values, expected ${outChannels}`,
          );
        }
        write(output, outChannels);
        return { op: "conv", input, output, inChannels, outChannels, weights: kernel, bias };
      }
      case "silu": {
        const input = slot(layer.input, `layer ${index} silu input`);
        const output = slot(layer.output, `layer ${index} silu output`);
        write(output, read(`layer ${index} silu`, input));
        return { op: "silu", input, output };
      }
      case "add": {
        const input = slot(layer.input, `layer ${index} add input`);
        const other = slot(layer.other, `layer ${index} add other`);
        const output = slot(layer.output, `layer ${index} add output`);
        const carried = read(`layer ${index} add`, input);
        const otherCarried = read(`layer ${index} add`, other);
        if (carried !== otherCarried) {
          throw new NnModelError(
            `layer ${index} add operands disagree: slot ${input} has ${carried} channels, slot ${other} has ${otherCarried}`,
          );
        }
        write(output, carried);
        return { op: "add", input, other, output };
      }
      case "repeatChannels": {
        const input = slot(layer.input, `layer ${index} repeatChannels input`);
        const output = slot(layer.output, `layer ${index} repeatChannels output`);
        const factor = integer(layer.factor, `layer ${index} repeatChannels factor`, 1);
        write(output, read(`layer ${index} repeatChannels`, input) * factor);
        return { op: "repeatChannels", input, output, factor };
      }
      case "depthToSpace": {
        const input = slot(layer.input, `layer ${index} depthToSpace input`);
        const output = slot(layer.output, `layer ${index} depthToSpace output`);
        const blockSize = integer(layer.blockSize, `layer ${index} depthToSpace blockSize`, 1);
        const carried = read(`layer ${index} depthToSpace`, input);
        const folded = blockSize * blockSize;
        if (carried % folded !== 0) {
          throw new NnModelError(
            `layer ${index} depthToSpace cannot fold ${carried} channels by block ${blockSize}`,
          );
        }
        write(output, carried / folded);
        return { op: "depthToSpace", input, output, blockSize };
      }
      case "clip": {
        const input = slot(layer.input, `layer ${index} clip input`);
        const output = slot(layer.output, `layer ${index} clip output`);
        const min = finite(layer.min, `layer ${index} clip min`);
        const max = finite(layer.max, `layer ${index} clip max`);
        if (min > max) {
          throw new NnModelError(`layer ${index} clip min ${min} is above max ${max}`);
        }
        write(output, read(`layer ${index} clip`, input));
        return { op: "clip", input, output, min, max };
      }
      default:
        throw new NnModelError(`layer ${index} has unknown op ${String(layer.op)}`);
    }
  });

  const output = slot(spec.output, "output");
  const carried = read("output", output);
  if (carried !== outputChannels) {
    throw new NnModelError(
      `output slot ${output} carries ${carried} channels but outputChannels is ${outputChannels}`,
    );
  }

  return {
    id: spec.id,
    inputChannels,
    outputChannels,
    output,
    slots,
    channels,
    layers,
  };
}
