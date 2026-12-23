/** The NN upscale pass engine: one shared WGSL pass set, run over a compiled model graph. */

export { NnModelError, parseNnGraph } from "./model";
export { type NnFrame, type NnFrameResult, NnRunner } from "./runner";
export type { NnLayer, NnModel } from "./types";
