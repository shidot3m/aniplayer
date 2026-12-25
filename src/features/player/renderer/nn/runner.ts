import { consumedSlots, outputDims, PARAMS_BYTES, paramsFor, SlotPool } from "./layout";
import { createNnPasses, type NnLayerDims, type NnPassSet, workgroupsFor } from "./passes";
import type { NnModel } from "./types";

/** One NCHW frame in, in the model's input channels. */
export interface NnFrame {
  width: number;
  height: number;
  data: Float32Array;
}

/** One NCHW frame out, in the model's output channels at the model's output size. */
export interface NnFrameResult {
  width: number;
  height: number;
  channels: number;
  data: Float32Array;
}

/**
 * Runs one parsed model over one frame on a GPU device.
 *
 * The runner owns the pass set: the same six pipelines serve every layer of every model,
 * and only the bindings and dispatch change between layers. All dispatches of a frame go
 * into one compute pass, then the output slot is copied back and read.
 */
export class NnRunner {
  private readonly device: GPUDevice;
  private readonly passes: NnPassSet;

  constructor(device: GPUDevice) {
    this.device = device;
    this.passes = createNnPasses(device);
  }

  async run(model: NnModel, frame: NnFrame): Promise<NnFrameResult> {
    const device = this.device;
    const expected = model.inputChannels * frame.width * frame.height;
    if (frame.data.length !== expected) {
      throw new Error(
        `frame carries ${frame.data.length} values, expected ${expected} for ${model.inputChannels}x${frame.width}x${frame.height}`,
      );
    }

    const dims: NnLayerDims[] = new Array(model.slots);
    dims[0] = { channels: model.inputChannels, width: frame.width, height: frame.height };
    const lastRead = new Array<number>(model.slots).fill(-1);
    model.layers.forEach((layer, index) => {
      for (const consumed of consumedSlots(layer)) lastRead[consumed] = index;
    });
    lastRead[model.output] = model.layers.length;

    const pool = new SlotPool(device);
    const owned: GPUBuffer[] = [];
    const slotBuffers: (GPUBuffer | null)[] = new Array(model.slots).fill(null);
    let readback: GPUBuffer | null = null;

    try {
      const input = pool.acquire(frame.data.byteLength);
      slotBuffers[0] = input;
      device.queue.writeBuffer(input, 0, frame.data);

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();

      for (const [index, layer] of model.layers.entries()) {
        const source = slotBuffers[layer.input];
        const sourceDims = dims[layer.input];
        if (!source || !sourceDims) {
          throw new Error(`layer ${index} reads slot ${layer.input} with no buffer`);
        }

        const target = outputDims(layer, sourceDims);
        dims[layer.output] = target;
        const targetBuffer = pool.acquire(target.channels * target.width * target.height * 4);

        const params = device.createBuffer({
          size: PARAMS_BYTES,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
        owned.push(params);
        device.queue.writeBuffer(params, 0, paramsFor(layer, sourceDims));

        let entries: GPUBindGroupEntry[];
        switch (layer.op) {
          case "conv": {
            const weights = device.createBuffer({
              size: layer.weights.byteLength,
              usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
            });
            const bias = device.createBuffer({
              size: layer.bias.byteLength,
              usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
            });
            owned.push(weights, bias);
            device.queue.writeBuffer(weights, 0, layer.weights);
            device.queue.writeBuffer(bias, 0, layer.bias);
            entries = [
              { binding: 0, resource: { buffer: source } },
              { binding: 1, resource: { buffer: weights } },
              { binding: 2, resource: { buffer: bias } },
              { binding: 3, resource: { buffer: targetBuffer } },
              { binding: 4, resource: { buffer: params } },
            ];
            break;
          }
          case "add": {
            const other = slotBuffers[layer.other];
            if (!other) throw new Error(`layer ${index} adds slot ${layer.other} with no buffer`);
            entries = [
              { binding: 0, resource: { buffer: source } },
              { binding: 1, resource: { buffer: other } },
              { binding: 2, resource: { buffer: targetBuffer } },
              { binding: 3, resource: { buffer: params } },
            ];
            break;
          }
          default:
            entries = [
              { binding: 0, resource: { buffer: source } },
              { binding: 1, resource: { buffer: targetBuffer } },
              { binding: 2, resource: { buffer: params } },
            ];
        }

        const pipeline = this.passes[layer.op];
        pass.setPipeline(pipeline);
        pass.setBindGroup(
          0,
          device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }),
        );
        const [workgroupsX, workgroupsY, workgroupsZ] = workgroupsFor(layer, sourceDims);
        pass.dispatchWorkgroups(workgroupsX, workgroupsY, workgroupsZ);

        slotBuffers[layer.output] = targetBuffer;
        for (const consumed of new Set(consumedSlots(layer))) {
          if (lastRead[consumed] !== index) continue;
          const buffer = slotBuffers[consumed];
          if (!buffer) continue;
          pool.release(buffer);
          slotBuffers[consumed] = null;
        }
      }

      pass.end();
      const finalDims = dims[model.output];
      const finalBuffer = slotBuffers[model.output];
      if (!finalDims || !finalBuffer) {
        throw new Error("model produced no output frame");
      }
      const bytes = finalDims.channels * finalDims.width * finalDims.height * 4;
      readback = device.createBuffer({
        size: bytes,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      encoder.copyBufferToBuffer(finalBuffer, 0, readback, 0, bytes);
      device.queue.submit([encoder.finish()]);

      await readback.mapAsync(GPUMapMode.READ);
      const data = new Float32Array(readback.getMappedRange().slice(0));
      readback.unmap();
      return {
        width: finalDims.width,
        height: finalDims.height,
        channels: finalDims.channels,
        data,
      };
    } finally {
      readback?.destroy();
      for (const buffer of owned) buffer.destroy();
      pool.destroy();
    }
  }
}
