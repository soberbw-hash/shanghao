import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

import {
  DEEPFILTER_BASE_SUPPRESSION_LEVEL,
  DEEPFILTER_RAW_ALIGNMENT_SAMPLES,
  DEEPFILTER_SPEECH_SUPPRESSION_LEVEL,
  PROTECTION_WORKLET_SOURCE,
  SPEECH_RAW_MIX,
  VOICE_SHAPER_WORKLET_SOURCE,
} from "../src/renderer/src/features/audio/microphoneProcessor";
import {
  advanceLoudnessBalance,
  createLoudnessBalanceState,
} from "../src/renderer/src/features/audio/loudnessBalance";
import { RelayPlaybackLead } from "../src/renderer/src/features/audio/RelayPlaybackLead";

const sampleRate = 48_000;
const blockSize = 128;
type Processor = {
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  isInitialized?: boolean;
  deEsserGain?: number;
  rawMix?: number;
  port: { onmessage: (event: { data: Record<string, number | boolean | string> }) => void };
};
type ProcessorConstructor = new (options?: {
  processorOptions: {
    wasmModule: WebAssembly.Module;
    modelBytes: Uint8Array;
    suppressionLevel: number;
  };
}) => Processor;

function loadWorklet(source: string, getAudioTime = () => 0): ProcessorConstructor {
  let processorConstructor: ProcessorConstructor | undefined;
  runInNewContext(source, {
    sampleRate,
    get currentTime() {
      return getAudioTime();
    },
    AudioWorkletProcessor: class {
      port = { postMessage: () => undefined };
    },
    registerProcessor: (_: string, constructor: ProcessorConstructor) => {
      processorConstructor = constructor;
    },
    WebAssembly,
    TextDecoder,
    TextEncoder,
    Float32Array,
    Uint8Array,
    console,
  });
  assert(processorConstructor);
  return processorConstructor;
}

function render(processor: Processor, input: Float32Array): Float32Array {
  const output = new Float32Array(input.length);
  for (let index = 0; index < input.length; index += blockSize) {
    processor.process(
      [[input.subarray(index, index + blockSize)]],
      [[output.subarray(index, index + blockSize)]],
    );
  }
  return output;
}

test("the shipped DeepFilter worklet aligns with raw speech in both room suppression modes", () => {
  const packageEntry = createRequire(import.meta.url).resolve("deepfilternet3-noise-filter");
  const bundle = readFileSync(path.join(path.dirname(packageEntry), "index.esm.js"), "utf8");
  const source = /var workletCode = ("(?:[^"\\]|\\.)*");/u.exec(bundle)?.[1];
  assert(source);
  const DeepFilter = loadWorklet(JSON.parse(source));
  const assets = new URL("../resources/deepfilter/", import.meta.url);
  const wasmModule = new WebAssembly.Module(readFileSync(new URL("df_bg.wasm", assets)));
  const modelBytes = readFileSync(new URL("DeepFilterNet3_onnx.tar.gz", assets));
  const input = new Float32Array(sampleRate);
  let phase = 0;
  for (let index = 0; index < input.length; index++) {
    const seconds = index / sampleRate;
    phase += ((2 * Math.PI) / sampleRate) * (130 + 46 * Math.sin(2 * Math.PI * 2.2 * seconds));
    const envelope = 0.12 * (0.4 + 0.6 * Math.sin(2 * Math.PI * 2.4 * seconds) ** 2);
    input[index] =
      envelope *
      (Math.sin(phase) +
        0.47 * Math.sin(2 * phase) +
        0.25 * Math.sin(5 * phase) +
        0.12 * Math.sin(13 * phase));
  }
  for (const suppressionLevel of [
    DEEPFILTER_BASE_SUPPRESSION_LEVEL,
    DEEPFILTER_SPEECH_SUPPRESSION_LEVEL,
  ]) {
    const processor = new DeepFilter({
      processorOptions: { wasmModule, modelBytes, suppressionLevel },
    });
    assert(processor.isInitialized);
    const output = render(processor, input);
    let bestCorrelation = 0;
    let bestLag = 0;
    for (let lag = 0; lag < 3_000; lag++) {
      let dot = 0;
      let inputEnergy = 0;
      let outputEnergy = 0;
      for (let index = 10_000; index < 38_000; index += 4) {
        const sample = input[index];
        const delayedSample = output[index + lag];
        dot += sample * delayedSample;
        inputEnergy += sample * sample;
        outputEnergy += delayedSample * delayedSample;
      }
      const correlation = dot / Math.sqrt(inputEnergy * outputEnergy);
      if (correlation > bestCorrelation) {
        bestCorrelation = correlation;
        bestLag = lag;
      }
    }
    assert(bestCorrelation > 0.8);
    assert(Math.abs(bestLag - DEEPFILTER_RAW_ALIGNMENT_SAMPLES) <= 4, `Measured lag: ${bestLag}`);
  }
});

test("raw voice stays audible through model warm-up, blends during speech and resumes on failure", () => {
  let frames = 0;
  const Protection = loadWorklet(PROTECTION_WORKLET_SOURCE, () => frames / sampleRate);
  const processor = new Protection();
  const raw = Float32Array.from(
    { length: blockSize },
    (_, index) => 0.06 * Math.sin((2 * Math.PI * 750 * index) / sampleRate),
  );
  const output = new Float32Array(blockSize);
  const renderBlocks = (blocks: number, processed: Float32Array) => {
    for (let block = 0; block < blocks; block++) {
      processor.process([[raw], [processed]], [[output]]);
      frames += blockSize;
    }
  };
  processor.port.onmessage({ data: { type: "mix", adaptive: true } });
  renderBlocks(16, new Float32Array(blockSize));
  assert.deepEqual(output, raw);
  renderBlocks(600, raw);
  assert(Math.abs((processor.rawMix ?? 0) - SPEECH_RAW_MIX) < 0.01);

  renderBlocks(300, new Float32Array(blockSize));
  assert((processor.rawMix ?? 0) > 0.25, "protect voiced input when the filter drops it");
  assert((processor.rawMix ?? 0) < 0.31, "do not replace the processed path with full raw audio");
  renderBlocks(500, raw);
  assert(
    Math.abs((processor.rawMix ?? 0) - SPEECH_RAW_MIX) < 0.01,
    "release once processing recovers",
  );

  processor.port.onmessage({ data: { type: "mix", raw: 1, processed: 0, timeConstant: 0.06 } });
  renderBlocks(160, new Float32Array(blockSize));
  assert((processor.rawMix ?? 0) > 0.99);
});

test("suppression dropout protection reaches a short word and its quieter ending", () => {
  const silence = new Float32Array(blockSize);
  const output = new Float32Array(blockSize);
  for (const talkingTogether of [false, true]) {
    let frames = 0;
    const Protection = loadWorklet(PROTECTION_WORKLET_SOURCE, () => frames / sampleRate);
    const processor = new Protection();
    const renderBlocks = (blocks: number, amplitude: number) => {
      for (let block = 0; block < blocks; block++) {
        const raw = Float32Array.from(
          { length: blockSize },
          (_, index) => amplitude * Math.sin((2 * Math.PI * 750 * (frames + index)) / sampleRate),
        );
        processor.process([[raw], [silence]], [[output]]);
        frames += blockSize;
      }
    };

    processor.port.onmessage({ data: { type: "mix", adaptive: true } });
    if (talkingTogether) processor.port.onmessage({ data: { type: "remote-level", level: 0.09 } });
    renderBlocks(450, 0);
    renderBlocks(18, 0.06); // 48 ms voiced onset, fully lost in the filtered path.
    assert((processor.rawMix ?? 0) > (talkingTogether ? 0.1 : 0.19));
    renderBlocks(18, 0.013); // A quiet ending should hold the protection briefly.
    assert((processor.rawMix ?? 0) > (talkingTogether ? 0.13 : 0.24));
    assert((processor.rawMix ?? 0) <= (talkingTogether ? 0.18 : 0.29));
    renderBlocks(450, 0.003);
    assert((processor.rawMix ?? 0) < 0.01, "return to filtered audio when speech ends");
  }
});

test("suppression dropout protection stays off for input tracking remote playback", () => {
  let frames = 0;
  const Protection = loadWorklet(PROTECTION_WORKLET_SOURCE, () => frames / sampleRate);
  const processor = new Protection();
  const silence = new Float32Array(blockSize);
  const output = new Float32Array(blockSize);
  processor.port.onmessage({ data: { type: "mix", adaptive: true } });
  for (let window = 0; window < 250; window++) {
    const level = 0.06 + 0.025 * Math.sin(window / 3);
    processor.port.onmessage({ data: { type: "remote-level", level } });
    for (let block = 0; block < 4; block++) {
      const raw = Float32Array.from(
        { length: blockSize },
        (_, index) => level * Math.sin((2 * Math.PI * 750 * (frames + index)) / sampleRate),
      );
      processor.process([[raw], [silence]], [[output]]);
      frames += blockSize;
    }
  }
  assert((processor.rawMix ?? 0) < 0.005);
});

test("voice shaping preserves speech presence and only tames prominent sibilance", () => {
  const VoiceShaper = loadWorklet(VOICE_SHAPER_WORKLET_SOURCE);
  const measure = (frequency: number, amplitude: number) => {
    const processor = new VoiceShaper();
    const input = Float32Array.from(
      { length: sampleRate },
      (_, index) => amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate),
    );
    const output = render(processor, input);
    const energy = (samples: Float32Array) =>
      samples.subarray(sampleRate / 2).reduce((sum, value) => sum + value * value, 0);
    return {
      gainDb: 10 * Math.log10(energy(output) / energy(input)),
      deEsserDb: 20 * Math.log10(processor.deEsserGain ?? 0),
    };
  };
  assert(measure(2_900, 0.3).deEsserDb > -0.15);
  const sibilance = measure(8_000, 0.3);
  assert(sibilance.deEsserDb <= -0.4 && sibilance.deEsserDb >= -2.51);
  assert(measure(2_200, 0.025).gainDb > 0.1);
  assert(Math.abs(measure(2_200, 0.003).gainDb) < 0.01);
});

test("quiet peers get a bounded early lift only after confirmed speech", () => {
  const measure = (speaking?: boolean, peak = 0.08) => {
    let state = createLoudnessBalanceState();
    for (let now = 1_000; now <= 1_500; now += 65) {
      state = advanceLoudnessBalance(state, { rms: 0.075, peak, now, enabled: true, speaking });
    }
    return state.gainDb;
  };
  const lift = measure(true);
  assert(lift > 0.5 && lift <= 2);
  assert.equal(measure(undefined), 0);
  assert.equal(measure(false), 0);
  assert.equal(measure(true, 0.84), 0);
});

test("relay lead responds to underruns and skips idle gaps and grouped pre-roll", () => {
  const lead = new RelayPlaybackLead();
  assert(lead.observe(0, 20, true) >= 0.079);
  assert(lead.observe(75, 20, true) > 0.09);
  assert(lead.observe(150, 20, true) > 0.105);
  assert(lead.observe(225, 20, true) <= 0.125);
  let steadyLead = 0;
  for (let time = 245; time <= 3_245; time += 20) steadyLead = lead.observe(time, 20, false);
  assert(steadyLead >= 0.06 && steadyLead < 0.061);
  assert(lead.observe(8_000, 100, true) < 0.061);
  assert(lead.observe(8_020, 20, false) < 0.061);
});
