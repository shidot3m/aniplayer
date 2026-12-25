/** The NN upscale pass engine: one shared WGSL pass set, run over a compiled model graph. */

export {
  consumedSlots,
  outputDims,
  PARAMS,
  PARAMS_BYTES,
  paramsFor,
  SlotPool,
} from "./layout";
export { NnModelError, parseNnGraph } from "./model";
export { createNnPasses, type NnLayerDims, type NnPassSet, workgroupsFor } from "./passes";
export { type NnFrame, type NnFrameResult, NnRunner } from "./runner";
export type { NnLayer, NnModel } from "./types";
export { PARAMS_WGSL } from "./wgsl";
