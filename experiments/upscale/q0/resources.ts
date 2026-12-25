/** Persistent weight and uniform buffers for one parsed Q0 model. */

import {
  consumedSlots,
  type NnLayerDims,
  type NnModel,
  type NnPassSet,
  outputDims,
  PARAMS_BYTES,
  paramsFor,
  type SlotPool,
  workgroupsFor,
} from "../../../src/features/player/renderer/nn";

type Dispatch = (
  pipeline: GPUComputePipeline,
  bindGroup: GPUBindGroup,
  workgroups: [number, number, number],
) => void;

export class ModelResources {
  readonly owned: GPUBuffer[] = [];
  private readonly weights = new Map<number, { weights: GPUBuffer; bias: GPUBuffer }>();
  private readonly params: GPUBuffer[] = [];

  constructor(
    private readonly device: GPUDevice,
    readonly model: NnModel,
    inputWidth: number,
    inputHeight: number,
  ) {
    const dims: NnLayerDims[] = new Array(model.slots);
    dims[0] = { channels: model.inputChannels, width: inputWidth, height: inputHeight };
    for (const [index, layer] of model.layers.entries()) {
      const sourceDims = dims[layer.input];
      dims[layer.output] = outputDims(layer, sourceDims);
      const params = device.createBuffer({
        size: PARAMS_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(params, 0, paramsFor(layer, sourceDims));
      this.params.push(params);
      this.owned.push(params);
      if (layer.op === "conv") {
        const weights = device.createBuffer({
          size: layer.weights.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        const bias = device.createBuffer({
          size: layer.bias.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        device.queue.writeBuffer(weights, 0, layer.weights);
        device.queue.writeBuffer(bias, 0, layer.bias);
        this.weights.set(index, { weights, bias });
        this.owned.push(weights, bias);
      }
    }
  }

  byteSize(): number {
    return this.owned.reduce((sum, buffer) => sum + buffer.size, 0);
  }

  encode(
    dispatch: Dispatch,
    pool: SlotPool,
    passes: NnPassSet,
    input: GPUBuffer,
    output: GPUBuffer,
    inputDims: NnLayerDims,
  ): void {
    const { model, device } = this;
    const dims: NnLayerDims[] = new Array(model.slots);
    dims[0] = inputDims;
    const lastRead = new Array<number>(model.slots).fill(-1);
    model.layers.forEach((layer, index) => {
      for (const consumed of consumedSlots(layer)) lastRead[consumed] = index;
    });
    lastRead[model.output] = model.layers.length;

    const slotBuffers: (GPUBuffer | null)[] = new Array(model.slots).fill(null);
    slotBuffers[0] = input;

    for (const [index, layer] of model.layers.entries()) {
      const source = slotBuffers[layer.input];
      const sourceDims = dims[layer.input];
      if (!source || !sourceDims) {
        throw new Error(`${model.id}: layer ${index} reads slot ${layer.input} with no buffer`);
      }
      const targetDims = outputDims(layer, sourceDims);
      dims[layer.output] = targetDims;
      const target =
        layer.output === model.output
          ? output
          : pool.acquire(targetDims.channels * targetDims.width * targetDims.height * 4);

      const params = this.params[index];
      let entries: GPUBindGroupEntry[];
      switch (layer.op) {
        case "conv": {
          const pair = this.weights.get(index);
          if (!pair) throw new Error(`${model.id}: layer ${index} has no weights`);
          entries = [
            { binding: 0, resource: { buffer: source } },
            { binding: 1, resource: { buffer: pair.weights } },
            { binding: 2, resource: { buffer: pair.bias } },
            { binding: 3, resource: { buffer: target } },
            { binding: 4, resource: { buffer: params } },
          ];
          break;
        }
        case "add": {
          const other = slotBuffers[layer.other];
          if (!other) {
            throw new Error(`${model.id}: layer ${index} adds slot ${layer.other} with no buffer`);
          }
          entries = [
            { binding: 0, resource: { buffer: source } },
            { binding: 1, resource: { buffer: other } },
            { binding: 2, resource: { buffer: target } },
            { binding: 3, resource: { buffer: params } },
          ];
          break;
        }
        default:
          entries = [
            { binding: 0, resource: { buffer: source } },
            { binding: 1, resource: { buffer: target } },
            { binding: 2, resource: { buffer: params } },
          ];
      }

      const pipeline = passes[layer.op];
      dispatch(
        pipeline,
        device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }),
        workgroupsFor(layer, sourceDims),
      );
      slotBuffers[layer.output] = target;
      for (const consumed of new Set(consumedSlots(layer))) {
        if (consumed === 0 || lastRead[consumed] !== index) continue;
        const buffer = slotBuffers[consumed];
        if (!buffer) continue;
        pool.release(buffer);
        slotBuffers[consumed] = null;
      }
    }
  }

  destroy(): void {
    for (const buffer of this.owned) buffer.destroy();
    this.owned.length = 0;
  }
}
