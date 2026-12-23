/** One model graph as the NN pass runner reads it: layers over numbered tensor slots. */

/** A fully resolved layer. Every layer reads slots and writes exactly one new slot. */
export type NnLayer =
  | {
      op: "conv";
      input: number;
      output: number;
      inChannels: number;
      outChannels: number;
      weights: Float32Array;
      bias: Float32Array;
    }
  | { op: "silu"; input: number; output: number }
  | { op: "add"; input: number; other: number; output: number }
  | { op: "repeatChannels"; input: number; output: number; factor: number }
  | { op: "depthToSpace"; input: number; output: number; blockSize: number }
  | { op: "clip"; input: number; output: number; min: number; max: number };

/**
 * A parsed model: the layers in execution order plus the channel count of every slot.
 * Slot 0 is the frame the caller uploads; `output` is the slot the runner reads back.
 * Spatial size is not stored here because it is the frame's, not the model's: depth-to-space
 * is the only layer that changes it and the runner tracks it per frame.
 */
export interface NnModel {
  id: string;
  inputChannels: number;
  outputChannels: number;
  output: number;
  slots: number;
  channels: number[];
  layers: NnLayer[];
}
