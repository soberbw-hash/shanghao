import type {
  AppSettings,
  DeepFilterAssets,
  LocalAudioDiagnostics,
  LowCutFrequency,
  MicEqualizerGains,
} from "@private-voice/shared";
import { MICROPHONE_PROCESSING_SAMPLE_RATE } from "@private-voice/shared";
import { DeepFilterNet3Core } from "deepfilternet3-noise-filter";

import { FOURTH_ORDER_BUTTERWORTH_Q } from "./filterMath";
import { SPEECH_PROTECTION_HANGOVER_MS } from "./speechProtection";
import { forwardMicrophoneInputLoss } from "./microphoneInputLoss";

export const MICROPHONE_EQ_FREQUENCIES = [80, 250, 1_000, 4_000, 12_000] as const;

export interface ProcessedMicrophoneStream {
  stream: MediaStream;
  /** Raw capture can be cloned for DSP changes without opening the device again. */
  inputStream?: MediaStream;
  processorDiagnostics: Pick<
    LocalAudioDiagnostics,
    | "noiseProcessor"
    | "speechProtection"
    | "voiceActivity"
    | "processingMode"
    | "doubleTalkDetected"
    | "remoteEchoDetected"
    | "speechProbability"
    | "remoteReferenceLevel"
    | "currentSuppressionLevel"
    | "rawProcessedMix"
    | "processorOverruns"
    | "averageProcessingMs"
    | "maxProcessingMs"
    | "voiceEnhancementProcessor"
    | "voiceEnhancementAverageProcessingMs"
    | "voiceEnhancementMaxProcessingMs"
    | "voiceEnhancementOverruns"
    | "rawInputPeak"
    | "inputOverload"
  >;
  ready: Promise<ProcessedMicrophoneStream["processorDiagnostics"]>;
  onDiagnostics: (
    listener: (diagnostics: ProcessedMicrophoneStream["processorDiagnostics"]) => void,
  ) => () => void;
  setSendVolume: (volume: number) => void;
  getSendVolume: () => number;
  setVoiceEnhancement: (enabled: boolean) => Promise<boolean>;
  setNoiseSuppressionStrength: (strength: AppSettings["noiseSuppressionStrength"]) => boolean;
  dispose: () => void;
}

interface DeepFilterAssetLoader {
  getAssetUrls: () => {
    wasm: string;
    model: string;
  };
  fetchAsset: (url: string) => Promise<ArrayBuffer>;
}

interface DeepFilterCoreInternals {
  assetLoader: DeepFilterAssetLoader;
}

interface DeepFilterNodeResult {
  core: DeepFilterNet3Core;
  node: AudioWorkletNode;
}

const DEEPFILTER_SAMPLE_RATE = MICROPHONE_PROCESSING_SAMPLE_RATE;
export const DEEPFILTER_BASE_SUPPRESSION_LEVEL = 34;
export const DEEPFILTER_SPEECH_SUPPRESSION_LEVEL = 24;
export const SPEECH_RAW_MIX = 0.12;
export const SPEECH_PROCESSED_MIX = 0.88;
const ROOM_SUPPRESSION_PROFILES = {
  auto: { noise: 42, speech: 27, raw: 0.08 },
  low: { noise: 27, speech: 20, raw: SPEECH_RAW_MIX },
  strong: { noise: 54, speech: 36, raw: 0.04 },
} as const;
// The pinned DeepFilter worklet delays both room suppression levels by 1,952
// samples at 48 kHz, including its frame buffering in 128-sample render blocks.
export const DEEPFILTER_RAW_ALIGNMENT_SAMPLES = 1_952;
const DEEPFILTER_WARMUP_FRAMES = DEEPFILTER_RAW_ALIGNMENT_SAMPLES + 256;
const PROCESSOR_CROSSFADE_SECONDS = 0.06;
const SPEECH_MIX_ATTACK_SECONDS = 0.035;
const DROPOUT_MIX_ATTACK_SECONDS = 0.012;
const DROPOUT_SPEECH_HOLD_MS = 140;
const SPEECH_MIX_RELEASE_SECONDS = 0.22;
const PROTECTION_WORKLET_NAME = "shanghao-microphone-protection";
const PROTECTION_ANALYSIS_FRAMES = 512;
const PROTECTION_DIAGNOSTICS_INTERVAL_MS = 250;
const VOICE_SHAPER_WORKLET_NAME = "shanghao-communication-voice-shaper";
const VOICE_SHAPER_DIAGNOSTICS_INTERVAL_FRAMES = DEEPFILTER_SAMPLE_RATE / 2;

/**
 * A no-lookahead communication voice shaper. The processor works one render
 * quantum at a time and keeps only envelope/filter state between calls. It
 * deliberately avoids FFTs, allocations and model inference on the audio
 * thread.
 */
export const VOICE_SHAPER_WORKLET_SOURCE = `
class ShangHaoCommunicationVoiceShaper extends AudioWorkletProcessor {
  constructor() {
    super();
    this.broadEnvelope = 0;
    this.compressorGain = 1;
    this.deEsserEnvelope = 0;
    this.deEsserReference = 0;
    this.deEsserGain = 1;
    this.lowBandState = 0;
    this.processedFrames = 0;
    this.processingTotalMs = 0;
    this.processingSamples = 0;
    this.maxProcessingMs = 0;
    this.overruns = 0;
    this.compressorAttack = Math.exp(-1 / (sampleRate * 0.009));
    this.compressorRelease = Math.exp(-1 / (sampleRate * 0.145));
    this.deEsserAttack = Math.exp(-1 / (sampleRate * 0.0025));
    this.deEsserRelease = Math.exp(-1 / (sampleRate * 0.085));
    this.lowBandCoefficient = 1 - Math.exp(-2 * Math.PI * 5600 / sampleRate);
    this.compressorThreshold = Math.pow(10, -20 / 20);
    this.deEsserThreshold = Math.pow(10, -28 / 20);
    this.minimumDeEsserGain = Math.pow(10, -2.5 / 20);
  }

  follow(current, target, attack, release) {
    const coefficient = target > current ? attack : release;
    return target + coefficient * (current - target);
  }

  process(inputs, outputs) {
    const startedAt = globalThis.performance?.now?.() ?? 0;
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!output) return true;
    if (!input) {
      output.fill(0);
      return true;
    }

    for (let index = 0; index < output.length; index += 1) {
      const sample = input[index] ?? 0;
      const absoluteSample = Math.abs(sample);
      this.broadEnvelope = this.follow(
        this.broadEnvelope,
        absoluteSample,
        this.compressorAttack,
        this.compressorRelease,
      );
      const compressionTarget = this.broadEnvelope > this.compressorThreshold
        ? Math.pow(this.compressorThreshold / this.broadEnvelope, 1 - 1 / 1.75)
        : 1;
      const compressorCoefficient = compressionTarget < this.compressorGain
        ? this.compressorAttack
        : this.compressorRelease;
      this.compressorGain = compressionTarget
        + compressorCoefficient * (this.compressorGain - compressionTarget);

      this.lowBandState += (sample - this.lowBandState) * this.lowBandCoefficient;
      const highBand = sample - this.lowBandState;
      this.deEsserEnvelope = this.follow(
        this.deEsserEnvelope,
        Math.abs(highBand),
        this.deEsserAttack,
        this.deEsserRelease,
      );
      this.deEsserReference = this.follow(
        this.deEsserReference,
        absoluteSample,
        this.deEsserAttack,
        this.deEsserRelease,
      );
      // Only tame highs that stand out against the whole signal. A loud syllable
      // with normal high-frequency energy should not engage the de-esser.
      const sibilanceThreshold = Math.max(this.deEsserThreshold, this.deEsserReference * 0.55);
      const deEsserTarget = this.deEsserEnvelope > sibilanceThreshold
        ? Math.max(
            this.minimumDeEsserGain,
            Math.pow(sibilanceThreshold / this.deEsserEnvelope, 0.65),
          )
        : 1;
      const deEsserCoefficient = deEsserTarget < this.deEsserGain
        ? this.deEsserAttack
        : this.deEsserRelease;
      this.deEsserGain = deEsserTarget
        + deEsserCoefficient * (this.deEsserGain - deEsserTarget);

      const deEssed = this.lowBandState + highBand * this.deEsserGain;
      const makeup = 1 + 0.1 * Math.min(1, Math.max(0, (this.broadEnvelope - 0.008) / 0.016));
      const shaped = deEssed * this.compressorGain * makeup;
      output[index] = Math.max(-1.15, Math.min(1.15, shaped));
    }

    const processingMs = (globalThis.performance?.now?.() ?? startedAt) - startedAt;
    const deadlineMs = output.length * 1000 / sampleRate;
    if (processingMs > deadlineMs) this.overruns += 1;
    this.processingTotalMs += processingMs;
    this.processingSamples += 1;
    this.maxProcessingMs = Math.max(this.maxProcessingMs, processingMs);
    this.processedFrames += output.length;
    if (this.processedFrames >= ${VOICE_SHAPER_DIAGNOSTICS_INTERVAL_FRAMES}) {
      this.processedFrames = 0;
      this.port.postMessage({
        type: "diagnostics",
        averageProcessingMs: this.processingTotalMs / Math.max(1, this.processingSamples),
        maxProcessingMs: this.maxProcessingMs,
        overruns: this.overruns,
      });
    }
    return true;
  }
}
registerProcessor("${VOICE_SHAPER_WORKLET_NAME}", ShangHaoCommunicationVoiceShaper);
`;

/**
 * The protection path is deliberately an AudioWorklet.  It owns the audio
 * clock, VAD/echo evidence and raw/processed crossfade so visual rendering
 * cannot delay AEC-adjacent protection decisions.  The main thread receives
 * low-rate diagnostics and only forwards DeepFilter level changes.
 */
export const PROTECTION_WORKLET_SOURCE = `
class ShangHaoMicrophoneProtection extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rawMix = 1;
    this.processedMix = 0;
    this.rawTarget = 1;
    this.processedTarget = 0;
    this.adaptiveMix = false;
    this.warmupFrames = 0;
    this.mixSmoothing = 1 - Math.exp(-1 / (sampleRate * 0.22));
    this.remoteLevel = 0;
    this.previousRms = 0;
    this.noiseFloor = 0.004;
    this.protectionActive = false;
    this.holdUntil = 0;
    this.mode = "noise";
    this.candidate = "noise";
    this.candidateSince = 0;
    this.modeHoldUntil = 0;
    this.previousSuppression = 34;
    this.noiseSuppression = 34;
    this.speechSuppression = 24;
    this.speechRawMix = ${SPEECH_RAW_MIX};
    this.frames = 0;
    this.squareTotal = 0;
    this.processedSquareTotal = 0;
    this.dropoutWindows = 0;
    this.lastClearSpeechAt = -Infinity;
    this.zeroCrossings = 0;
    this.previousRawSample = 0;
    this.hasPreviousRawSample = false;
    this.micHistory = [];
    this.remoteHistory = [];
    this.overruns = 0;
    this.processingTotalMs = 0;
    this.processingSamples = 0;
    this.maxProcessingMs = 0;
    this.port.onmessage = (event) => {
      const message = event.data;
      if (!message) return;
      if (message.type === "remote-level") {
        this.remoteLevel = Number.isFinite(message.level) ? Math.max(0, message.level) : 0;
      } else if (message.type === "suppression-profile") {
        this.noiseSuppression = message.noise;
        this.speechSuppression = message.speech;
        this.speechRawMix = message.raw;
        this.previousSuppression = message.noise;
      } else if (message.type === "mix") {
        this.adaptiveMix = message.adaptive === true;
        this.warmupFrames = this.adaptiveMix ? ${DEEPFILTER_WARMUP_FRAMES} : 0;
        this.dropoutWindows = 0;
        this.lastClearSpeechAt = -Infinity;
        this.rawTarget = this.adaptiveMix ? 1 : Math.max(0, Math.min(1, message.raw));
        this.processedTarget = this.adaptiveMix ? 0 : Math.max(0, Math.min(1, message.processed));
        const timeConstant = Math.max(0.008, message.timeConstant || 0.22);
        // process() advances this envelope for every sample, not once per 128-frame block.
        this.mixSmoothing = 1 - Math.exp(-1 / (sampleRate * timeConstant));
      }
    };
  }

  smooth(current, target) {
    return current + (target - current) * this.mixSmoothing;
  }

  classify(micRms, speechProbability, remoteLevel, echoCorrelation, now) {
    const remoteActive = remoteLevel >= 0.018;
    const nearSpeech = speechProbability >= 0.58 && micRms >= 0.006;
    const echoLikely = remoteActive && echoCorrelation >= 0.48;
    const candidate = nearSpeech && remoteActive
      ? "double_talk"
      : nearSpeech
        ? "near_speech"
        : echoLikely || remoteActive
          ? "echo"
          : "noise";
    const candidateSince = candidate === this.candidate ? this.candidateSince : now;
    const attackMs = candidate === "double_talk" || candidate === "near_speech" ? 35 : 110;
    const canSwitch = candidate === this.mode || now - candidateSince >= attackMs;
    const nextMode = canSwitch ? candidate : this.mode;
    const holdUntil = nextMode === "double_talk" || nextMode === "near_speech"
      ? Math.max(this.modeHoldUntil, now + 360)
      : this.modeHoldUntil;
    this.candidate = candidate;
    this.candidateSince = candidateSince;
    if (now >= this.modeHoldUntil || nextMode === "double_talk" || nextMode === "near_speech") {
      this.mode = nextMode;
      this.modeHoldUntil = holdUntil;
    }
    return this.mode;
  }

  process(inputs, outputs) {
    const startedAt = globalThis.performance?.now?.() ?? 0;
    const raw = inputs[0]?.[0];
    const processed = inputs[1]?.[0];
    const output = outputs[0]?.[0];
    if (!output) return true;
    if (processed) this.warmupFrames = Math.max(0, this.warmupFrames - output.length);
    for (let index = 0; index < output.length; index += 1) {
      this.rawMix = this.smooth(this.rawMix, this.rawTarget);
      this.processedMix = this.smooth(this.processedMix, this.processedTarget);
      const rawSample = raw?.[index] ?? 0;
      const processedSample = processed?.[index] ?? 0;
      const sample = rawSample * this.rawMix + processedSample * this.processedMix;
      output[index] = sample;
      // Preserve the established protection input: measure filtered microphone
      // audio, not the already mixed DeepFilter output.
      this.squareTotal += rawSample * rawSample;
      this.processedSquareTotal += processedSample * processedSample;
      if (this.hasPreviousRawSample && this.previousRawSample * rawSample < 0) {
        this.zeroCrossings += 1;
      }
      this.previousRawSample = rawSample;
      this.hasPreviousRawSample = true;
      this.frames += 1;
      if (this.frames === ${PROTECTION_ANALYSIS_FRAMES}) {
        this.analyzeWindow(startedAt, output.length);
        this.frames = 0;
        this.squareTotal = 0;
        this.processedSquareTotal = 0;
        this.zeroCrossings = 0;
      }
    }
    return true;
  }

  analyzeWindow(startedAt, blockFrames) {
      const rms = Math.sqrt(this.squareTotal / this.frames);
      const zeroCrossingRate = this.zeroCrossings / this.frames;
      const continuity = Math.min(1, rms / Math.max(0.002, Math.abs(rms - this.previousRms) * 4));
      const speechProbability = Math.max(0, Math.min(1,
        (rms - this.noiseFloor * 1.45) * 36
          + continuity * 0.34
          + (zeroCrossingRate > 0.02 && zeroCrossingRate < 0.28 ? 0.28 : 0)
      ));
      const now = currentTime * 1000;
      if (!this.protectionActive && rms < Math.max(0.025, this.noiseFloor * 3.2)) {
        this.noiseFloor += (rms - this.noiseFloor) * 0.018;
      }
      const openThreshold = Math.max(0.007, Math.min(0.06, this.noiseFloor * 2.4 + 0.003));
      const closeThreshold = Math.max(0.0045, openThreshold * 0.55);
      const voiceDetected = this.protectionActive ? rms >= closeThreshold : rms >= openThreshold;
      if (voiceDetected) this.holdUntil = now + ${SPEECH_PROTECTION_HANGOVER_MS};
      this.protectionActive = voiceDetected || now < this.holdUntil;
      this.micHistory.push(rms);
      this.remoteHistory.push(this.remoteLevel);
      if (this.micHistory.length > 14) this.micHistory.shift();
      if (this.remoteHistory.length > 14) this.remoteHistory.shift();
      let micMean = 0;
      let remoteMean = 0;
      for (let index = 0; index < this.micHistory.length; index += 1) {
        micMean += this.micHistory[index] ?? 0;
        remoteMean += this.remoteHistory[index] ?? 0;
      }
      micMean /= Math.max(1, this.micHistory.length);
      remoteMean /= Math.max(1, this.remoteHistory.length);
      let covariance = 0;
      let micVariance = 0;
      let remoteVariance = 0;
      for (let index = 0; index < this.micHistory.length; index += 1) {
        const micDelta = (this.micHistory[index] ?? 0) - micMean;
        const remoteDelta = (this.remoteHistory[index] ?? 0) - remoteMean;
        covariance += micDelta * remoteDelta;
        micVariance += micDelta * micDelta;
        remoteVariance += remoteDelta * remoteDelta;
      }
      const echoCorrelation = this.remoteLevel > 0.002 && this.micHistory.length >= 6
        ? Math.max(0, Math.min(1, covariance / Math.sqrt(Math.max(1e-9, micVariance * remoteVariance))))
        : 0;
      const mode = this.classify(rms, speechProbability, this.remoteLevel, echoCorrelation, now);
      const targetSuppression = mode === "near_speech" || mode === "double_talk" ? this.speechSuppression : this.noiseSuppression;
      if (this.adaptiveMix && this.warmupFrames === 0) {
        const remoteActive = this.remoteLevel >= 0.018;
        const echoRisk = remoteActive && echoCorrelation >= 0.38;
        if (echoRisk) this.lastClearSpeechAt = -Infinity;
        else if (speechProbability >= 0.58 && rms >= 0.006) this.lastClearSpeechAt = now;
        const speechEdge = now - this.lastClearSpeechAt <= ${DROPOUT_SPEECH_HOLD_MS}
          && rms >= Math.max(0.0045, this.noiseFloor * 1.2);
        const processedRms = Math.sqrt(this.processedSquareTotal / this.frames);
        // Two analysis windows catch short words before the slower mode transition.
        this.dropoutWindows = speechEdge && processedRms < rms * 0.08
          ? Math.min(2, this.dropoutWindows + 1)
          : 0;
        const protectingDropout = this.dropoutWindows === 2;
        const rawTarget = echoRisk ? 0
          : protectingDropout ? (remoteActive ? 0.18 : 0.29)
          : mode === "near_speech" && !remoteActive ? this.speechRawMix
          : mode === "double_talk" ? 0.08 : 0;
        if (rawTarget !== this.rawTarget) {
          const timeConstant = echoRisk || (protectingDropout && rawTarget > this.rawTarget)
            ? ${DROPOUT_MIX_ATTACK_SECONDS}
            : rawTarget > this.rawTarget ? ${SPEECH_MIX_ATTACK_SECONDS} : ${SPEECH_MIX_RELEASE_SECONDS};
          this.mixSmoothing = 1 - Math.exp(-1 / (sampleRate * timeConstant));
          this.rawTarget = rawTarget;
          this.processedTarget = 1 - rawTarget;
        }
      }
      const suppressionSmoothing = this.protectionActive ? 0.68 : 0.12;
      this.previousSuppression += (targetSuppression - this.previousSuppression) * suppressionSmoothing;
      const processingMs = (globalThis.performance?.now?.() ?? startedAt) - startedAt;
      const deadlineMs = blockFrames * 1000 / sampleRate;
      if (processingMs > deadlineMs) this.overruns += 1;
      this.processingTotalMs += processingMs;
      this.processingSamples += 1;
      this.maxProcessingMs = Math.max(this.maxProcessingMs, processingMs);
      this.previousRms = rms;
      this.port.postMessage({
        type: "analysis",
        rms,
        speechProbability,
        remoteLevel: this.remoteLevel,
        echoCorrelation,
        mode,
        protectionActive: this.protectionActive,
        rawMix: this.rawMix,
        processedMix: this.processedMix,
        targetSuppression: Math.round(this.previousSuppression),
        processorOverruns: this.overruns,
        averageProcessingMs: this.processingTotalMs / Math.max(1, this.processingSamples),
        maxProcessingMs: this.maxProcessingMs,
      });
  }
}
registerProcessor("${PROTECTION_WORKLET_NAME}", ShangHaoMicrophoneProtection);
`;

let deepFilterAssetsPromise: Promise<DeepFilterAssets> | undefined;
let prewarmedDeepFilterCore: Promise<DeepFilterNet3Core> | undefined;

const loadDeepFilterAssets = (): Promise<DeepFilterAssets> => {
  deepFilterAssetsPromise ??= window.desktopApi.audio.getDeepFilterAssets().catch((error) => {
    deepFilterAssetsPromise = undefined;
    throw error;
  });
  return deepFilterAssetsPromise;
};

export const prewarmDeepFilterAssets = async (): Promise<void> => {
  const assets = await loadDeepFilterAssets();
  if (assets.wasm.byteLength === 0 || assets.model.byteLength === 0) {
    deepFilterAssetsPromise = undefined;
    throw new Error("deepfilter_assets_empty");
  }
  // Compilation is independent of microphone permission and can finish on the home page.
  prewarmedDeepFilterCore ??= initializeDeepFilterCore().catch((error) => {
    prewarmedDeepFilterCore = undefined;
    throw error;
  });
  await prewarmedDeepFilterCore;
};

const announceDeepFilterUnavailable = (reason: string): void => {
  window.dispatchEvent(new CustomEvent("shanghao:deepfilter-unavailable", { detail: { reason } }));
};

const announceVoiceEnhancementUnavailable = (reason: string): void => {
  window.dispatchEvent(
    new CustomEvent("shanghao:voice-enhancement-unavailable", { detail: { reason } }),
  );
};

const crossfade = (context: AudioContext, from: GainNode, to: GainNode): void => {
  const now = context.currentTime;
  from.gain.cancelScheduledValues(now);
  to.gain.cancelScheduledValues(now);
  from.gain.setValueAtTime(from.gain.value, now);
  to.gain.setValueAtTime(to.gain.value, now);
  from.gain.linearRampToValueAtTime(0, now + PROCESSOR_CROSSFADE_SECONDS);
  to.gain.linearRampToValueAtTime(1, now + PROCESSOR_CROSSFADE_SECONDS);
};

const initializeDeepFilterCore = async (): Promise<DeepFilterNet3Core> => {
  const core = new DeepFilterNet3Core({
    sampleRate: DEEPFILTER_SAMPLE_RATE,
    noiseReductionLevel: DEEPFILTER_BASE_SUPPRESSION_LEVEL,
    assetConfig: { cdnUrl: "shanghao://deepfilter" },
  });
  const loader: DeepFilterAssetLoader = {
    getAssetUrls: () => ({
      wasm: "shanghao://deepfilter/df_bg.wasm",
      model: "shanghao://deepfilter/DeepFilterNet3_onnx.tar.gz",
    }),
    fetchAsset: async (url) => {
      const assets = await loadDeepFilterAssets();
      return url.endsWith(".wasm") ? assets.wasm : assets.model;
    },
  };
  (core as unknown as DeepFilterCoreInternals).assetLoader = loader;

  try {
    await core.initialize();
    return core;
  } catch (error) {
    core.destroy();
    throw error;
  }
};

const createDeepFilterNode = async (context: AudioContext): Promise<DeepFilterNodeResult> => {
  if (!context.audioWorklet) throw new Error("audio_worklet_unavailable");
  const prepared = prewarmedDeepFilterCore;
  prewarmedDeepFilterCore = undefined;
  const core = await (prepared ?? initializeDeepFilterCore());
  try {
    const node = await core.createAudioWorkletNode(context);
    core.setNoiseSuppressionEnabled(true);
    core.setSuppressionLevel(DEEPFILTER_BASE_SUPPRESSION_LEVEL);
    return { core, node };
  } catch (error) {
    core.destroy();
    throw error;
  }
};

const createProtectionWorkletNode = async (context: AudioContext): Promise<AudioWorkletNode> => {
  if (!context.audioWorklet) throw new Error("audio_worklet_unavailable");
  const moduleUrl = URL.createObjectURL(
    new Blob([PROTECTION_WORKLET_SOURCE], { type: "text/javascript" }),
  );
  try {
    await context.audioWorklet.addModule(moduleUrl);
  } finally {
    URL.revokeObjectURL(moduleUrl);
  }
  return new AudioWorkletNode(context, PROTECTION_WORKLET_NAME, {
    numberOfInputs: 2,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
};

export const normalizeEqualizerGains = (gains?: number[]): MicEqualizerGains =>
  Array.from({ length: MICROPHONE_EQ_FREQUENCIES.length }, (_, index) => {
    const gain = gains?.[index];
    return typeof gain === "number" && Number.isFinite(gain)
      ? Math.max(-12, Math.min(12, gain))
      : 0;
  }) as MicEqualizerGains;

export const connectMicrophoneEqualizer = (
  context: AudioContext,
  source: AudioNode,
  gains: number[],
  lowCutFrequency: LowCutFrequency = "75",
): AudioNode => {
  let currentNode = source;
  const normalizedGains = normalizeEqualizerGains(gains);

  if (lowCutFrequency !== "off") {
    FOURTH_ORDER_BUTTERWORTH_Q.forEach((quality) => {
      const lowCut = context.createBiquadFilter();
      lowCut.type = "highpass";
      lowCut.frequency.setValueAtTime(Number(lowCutFrequency), context.currentTime);
      lowCut.Q.setValueAtTime(quality, context.currentTime);
      currentNode.connect(lowCut);
      currentNode = lowCut;
    });
  }

  MICROPHONE_EQ_FREQUENCIES.forEach((frequency, index) => {
    const filter = context.createBiquadFilter();
    filter.type =
      index === 0
        ? "lowshelf"
        : index === MICROPHONE_EQ_FREQUENCIES.length - 1
          ? "highshelf"
          : "peaking";
    filter.frequency.setValueAtTime(frequency, context.currentTime);
    filter.Q.setValueAtTime(
      index === 0 || index === MICROPHONE_EQ_FREQUENCIES.length - 1 ? 0.7 : 1.05,
      context.currentTime,
    );
    filter.gain.setValueAtTime(normalizedGains[index] ?? 0, context.currentTime);
    currentNode.connect(filter);
    currentNode = filter;
  });

  return currentNode;
};

const connectMicrophoneLowCut = (
  context: AudioContext,
  source: AudioNode,
  lowCutFrequency: LowCutFrequency,
): AudioNode => {
  let currentNode = source;
  if (lowCutFrequency === "off") return currentNode;
  FOURTH_ORDER_BUTTERWORTH_Q.forEach((quality) => {
    const lowCut = context.createBiquadFilter();
    lowCut.type = "highpass";
    lowCut.frequency.setValueAtTime(Number(lowCutFrequency), context.currentTime);
    lowCut.Q.setValueAtTime(quality, context.currentTime);
    currentNode.connect(lowCut);
    currentNode = lowCut;
  });
  return currentNode;
};

interface CommunicationVoiceShaper {
  mudCut: BiquadFilterNode;
  clarity: BiquadFilterNode;
  worklet: AudioWorkletNode;
}

const createVoiceShaperWorkletNode = async (context: AudioContext): Promise<AudioWorkletNode> => {
  if (!context.audioWorklet) throw new Error("audio_worklet_unavailable");
  const moduleUrl = URL.createObjectURL(
    new Blob([VOICE_SHAPER_WORKLET_SOURCE], { type: "text/javascript" }),
  );
  try {
    await context.audioWorklet.addModule(moduleUrl);
  } finally {
    URL.revokeObjectURL(moduleUrl);
  }
  return new AudioWorkletNode(context, VOICE_SHAPER_WORKLET_NAME, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
};

const connectCommunicationVoiceShaper = async (
  context: AudioContext,
  source: AudioNode,
  processedGain: GainNode,
  isDisposed: () => boolean,
  onDiagnostics: (diagnostics: {
    averageProcessingMs: number;
    maxProcessingMs: number;
    overruns: number;
  }) => void,
  onRuntimeFailure: () => void,
): Promise<CommunicationVoiceShaper | undefined> => {
  const worklet = await createVoiceShaperWorkletNode(context);
  if (isDisposed()) return undefined;
  const mudCut = context.createBiquadFilter();
  mudCut.type = "peaking";
  mudCut.frequency.value = 240;
  mudCut.Q.value = 0.82;
  mudCut.gain.value = -0.8;
  const clarity = context.createBiquadFilter();
  clarity.type = "peaking";
  clarity.frequency.value = 2_200;
  clarity.Q.value = 0.75;
  clarity.gain.value = 1.2;
  source.connect(mudCut);
  mudCut.connect(clarity);
  clarity.connect(worklet);
  worklet.connect(processedGain);

  worklet.port.onmessage = (event: MessageEvent) => {
    if (event.data?.type !== "diagnostics") return;
    onDiagnostics({
      averageProcessingMs: Number(event.data.averageProcessingMs) || 0,
      maxProcessingMs: Number(event.data.maxProcessingMs) || 0,
      overruns: Number(event.data.overruns) || 0,
    });
  };
  worklet.onprocessorerror = () => {
    worklet.onprocessorerror = null;
    onRuntimeFailure();
  };

  return { mudCut, clarity, worklet };
};

export const createProcessedMicrophoneStream = async (
  inputStream: MediaStream,
  settings: Pick<
    AppSettings,
    | "micEqualizerGains"
    | "lowCutFrequency"
    | "isNoiseSuppressionEnabled"
    | "noiseSuppressionStrength"
    | "isVoiceEnhancementEnabled"
  > & {
    microphoneSendVolume?: number;
    getRemoteReferenceLevel?: () => number;
    /** Remote sources own their track and must survive DSP graph replacement. */
    stopInputOnDispose?: boolean;
  },
): Promise<ProcessedMicrophoneStream> => {
  const userGains = normalizeEqualizerGains(settings.micEqualizerGains);
  const suppression = ROOM_SUPPRESSION_PROFILES[settings.noiseSuppressionStrength ?? "auto"];
  const processorDiagnostics: ProcessedMicrophoneStream["processorDiagnostics"] = {
    noiseProcessor: settings.isNoiseSuppressionEnabled ? "deepfilter_loading" : "bypass",
    speechProtection: "inactive",
    voiceActivity: "inactive",
    processingMode: "noise",
    doubleTalkDetected: false,
    remoteEchoDetected: false,
    speechProbability: 0,
    remoteReferenceLevel: 0,
    currentSuppressionLevel: settings.isNoiseSuppressionEnabled ? suppression.noise : undefined,
    rawProcessedMix: settings.isNoiseSuppressionEnabled
      ? { raw: 0, processed: 1 }
      : { raw: 1, processed: 0 },
    processorOverruns: 0,
    averageProcessingMs: 0,
    maxProcessingMs: 0,
    voiceEnhancementProcessor: "bypass",
    voiceEnhancementAverageProcessingMs: 0,
    voiceEnhancementMaxProcessingMs: 0,
    voiceEnhancementOverruns: 0,
    rawInputPeak: 0,
    inputOverload: "normal",
  };
  const sendVolume = Math.max(0.5, Math.min(1.5, settings.microphoneSendVolume ?? 1));
  let disposed = false;
  let removeInputLossListener: (() => void) | undefined;
  let lastPublishedDiagnosticsAt = 0;
  const diagnosticsListeners = new Set<
    (diagnostics: ProcessedMicrophoneStream["processorDiagnostics"]) => void
  >();
  const publishDiagnostics = (force = false) => {
    const now = performance.now();
    if (!force && now - lastPublishedDiagnosticsAt < PROTECTION_DIAGNOSTICS_INTERVAL_MS) return;
    lastPublishedDiagnosticsAt = now;
    const snapshot = { ...processorDiagnostics };
    for (const listener of diagnosticsListeners) listener(snapshot);
  };

  const context = new AudioContext({
    latencyHint: "interactive",
    sampleRate: DEEPFILTER_SAMPLE_RATE,
  });
  let remoteReferenceTimer: number | undefined;
  let inputOverloadTimer: number | undefined;
  try {
    await context.resume();

    const source = context.createMediaStreamSource(inputStream);
    const destination = context.createMediaStreamDestination();
    removeInputLossListener = forwardMicrophoneInputLoss(
      inputStream,
      destination.stream,
      () => disposed,
    );
    const outputGain = context.createGain();
    const outputLimiter = context.createDynamicsCompressor();
    outputGain.gain.value = sendVolume;
    outputLimiter.threshold.value = -3;
    outputLimiter.knee.value = 4;
    outputLimiter.ratio.value = 12;
    outputLimiter.attack.value = 0.003;
    outputLimiter.release.value = 0.12;
    outputGain.connect(outputLimiter);
    outputLimiter.connect(destination);
    const filtered = connectMicrophoneLowCut(context, source, settings.lowCutFrequency);
    const blendBus = context.createGain();
    const rawInputAnalyser = context.createAnalyser();
    // Cover the full 100 ms polling interval at 48 kHz, including transient peaks.
    rawInputAnalyser.fftSize = 8192;
    rawInputAnalyser.smoothingTimeConstant = 0;
    const rawInputMonitorSilence = context.createGain();
    rawInputMonitorSilence.gain.value = 0;
    source.connect(rawInputAnalyser);
    rawInputAnalyser.connect(rawInputMonitorSilence);
    rawInputMonitorSilence.connect(blendBus);
    const voiceOutput = context.createGain();
    const voiceWetGain = context.createGain();
    const voiceDryGain = context.createGain();
    voiceWetGain.gain.value = 0;
    blendBus.connect(voiceDryGain);
    voiceDryGain.connect(voiceOutput);
    voiceWetGain.connect(voiceOutput);
    let voiceShaper: CommunicationVoiceShaper | undefined;
    let voiceUnavailable = false;
    const setVoiceEnhancement = async (enabled: boolean): Promise<boolean> => {
      if (disposed) return false;
      if (enabled && !voiceShaper && !voiceUnavailable) {
        try {
          voiceShaper = await connectCommunicationVoiceShaper(
            context,
            blendBus,
            voiceWetGain,
            () => disposed,
            (diagnostics) => {
              if (disposed) return;
              processorDiagnostics.voiceEnhancementAverageProcessingMs =
                diagnostics.averageProcessingMs;
              processorDiagnostics.voiceEnhancementMaxProcessingMs = diagnostics.maxProcessingMs;
              processorDiagnostics.voiceEnhancementOverruns = diagnostics.overruns;
              publishDiagnostics();
            },
            () => {
              if (disposed) return;
              voiceUnavailable = true;
              crossfade(context, voiceWetGain, voiceDryGain);
              if (processorDiagnostics.voiceEnhancementProcessor !== "dsp_active") return;
              processorDiagnostics.voiceEnhancementProcessor = "dsp_unavailable";
              publishDiagnostics(true);
              announceVoiceEnhancementUnavailable("processor_runtime_error");
            },
          );
        } catch (error) {
          if (disposed) return false;
          processorDiagnostics.voiceEnhancementProcessor = "dsp_unavailable";
          publishDiagnostics(true);
          announceVoiceEnhancementUnavailable(
            error instanceof Error ? error.message : "processor_initialization_failed",
          );
          return false;
        }
      }
      if (disposed || (enabled && (!voiceShaper || voiceUnavailable))) return false;
      const next = enabled ? "dsp_active" : "bypass";
      if (processorDiagnostics.voiceEnhancementProcessor === next) return true;
      if (enabled) crossfade(context, voiceDryGain, voiceWetGain);
      else crossfade(context, voiceWetGain, voiceDryGain);
      processorDiagnostics.voiceEnhancementProcessor = next;
      publishDiagnostics(true);
      return true;
    };
    if (settings.isVoiceEnhancementEnabled) await setVoiceEnhancement(true);
    const equalized = connectMicrophoneEqualizer(context, voiceOutput, userGains, "off");
    equalized.connect(outputGain);
    const rawGain = context.createGain();
    rawGain.gain.value = 1;
    const rawDelay = settings.isNoiseSuppressionEnabled ? context.createDelay(0.05) : undefined;
    if (rawDelay) {
      rawDelay.delayTime.value = DEEPFILTER_RAW_ALIGNMENT_SAMPLES / DEEPFILTER_SAMPLE_RATE;
      filtered.connect(rawDelay);
      rawDelay.connect(rawGain);
    } else {
      filtered.connect(rawGain);
    }
    if (!settings.isNoiseSuppressionEnabled) rawGain.connect(blendBus);

    let activeProcessor: DeepFilterNodeResult | undefined;
    let processedGain: GainNode | undefined;
    let protectionWorklet: AudioWorkletNode | undefined;
    let protectionMonitorSilence: GainNode | undefined;
    let currentSuppressionLevel: number = suppression.noise;
    let lastAppliedSuppressionLevel: number = suppression.noise;
    const rawInputSamples = new Float32Array(rawInputAnalyser.fftSize);
    let overloadFrames = 0;
    let recoveryFrames = 0;
    inputOverloadTimer = window.setInterval(() => {
      if (disposed) return;
      rawInputAnalyser.getFloatTimeDomainData(rawInputSamples);
      let peak = 0;
      for (const sample of rawInputSamples) peak = Math.max(peak, Math.abs(sample));
      processorDiagnostics.rawInputPeak = peak;
      if (peak >= 0.985) {
        overloadFrames += 1;
        recoveryFrames = 0;
      } else if (peak < 0.94) {
        overloadFrames = 0;
        recoveryFrames += 1;
      } else {
        overloadFrames = 0;
        recoveryFrames = 0;
      }
      if (overloadFrames >= 5 && processorDiagnostics.inputOverload !== "warning") {
        processorDiagnostics.inputOverload = "warning";
        publishDiagnostics(true);
        window.dispatchEvent(new CustomEvent("shanghao:microphone-input-overload"));
      } else if (recoveryFrames >= 15 && processorDiagnostics.inputOverload !== "normal") {
        processorDiagnostics.inputOverload = "normal";
        publishDiagnostics(true);
      }
    }, 100);
    const fallbackToRaw = (reason: string) => {
      if (disposed || processorDiagnostics.noiseProcessor === "deepfilter_unavailable") return;
      processorDiagnostics.noiseProcessor = "deepfilter_unavailable";
      processorDiagnostics.speechProtection = "inactive";
      processorDiagnostics.currentSuppressionLevel = undefined;
      processorDiagnostics.rawProcessedMix = { raw: 1, processed: 0 };
      if (protectionWorklet) {
        protectionWorklet.port.postMessage({
          type: "mix",
          raw: 1,
          processed: 0,
          timeConstant: PROCESSOR_CROSSFADE_SECONDS,
        });
      } else if (processedGain) {
        crossfade(context, processedGain, rawGain);
      }
      publishDiagnostics(true);
      resolveReady?.({ ...processorDiagnostics });
      resolveReady = undefined;
      announceDeepFilterUnavailable(reason);
    };
    let resolveReady:
      ((diagnostics: ProcessedMicrophoneStream["processorDiagnostics"]) => void) | undefined;
    const ready = new Promise<ProcessedMicrophoneStream["processorDiagnostics"]>((resolve) => {
      resolveReady = resolve;
    });

    {
      try {
        protectionWorklet = await createProtectionWorkletNode(context);
        if (settings.isNoiseSuppressionEnabled) {
          protectionWorklet.port.postMessage({ type: "suppression-profile", ...suppression });
        }
        rawGain.connect(protectionWorklet, 0, 0);
        if (settings.isNoiseSuppressionEnabled) protectionWorklet.connect(blendBus);
        // A disabled send Track may stop pulling its destination. Keep only the
        // existing local analysis alive through an exactly silent local branch.
        protectionMonitorSilence = context.createGain();
        protectionMonitorSilence.gain.value = 0;
        protectionWorklet.connect(protectionMonitorSilence);
        protectionMonitorSilence.connect(context.destination);
        protectionWorklet.port.postMessage({
          type: "mix",
          raw: 1,
          processed: 0,
          timeConstant: 0.008,
        });
        remoteReferenceTimer = window.setInterval(() => {
          if (disposed || !protectionWorklet) return;
          protectionWorklet.port.postMessage({
            type: "remote-level",
            level: Math.max(0, settings.getRemoteReferenceLevel?.() ?? 0),
          });
        }, 50);
        protectionWorklet.port.onmessage = (event: MessageEvent) => {
          if (disposed || event.data?.type !== "analysis") return;
          const analysis = event.data as {
            speechProbability: number;
            remoteLevel: number;
            echoCorrelation: number;
            mode: "noise" | "echo" | "near_speech" | "double_talk";
            protectionActive: boolean;
            rawMix: number;
            processedMix: number;
            targetSuppression: number;
            processorOverruns: number;
            averageProcessingMs: number;
            maxProcessingMs: number;
          };
          const modeChanged = processorDiagnostics.processingMode !== analysis.mode;
          const protectionChanged =
            processorDiagnostics.speechProtection !==
            (analysis.protectionActive ? "active" : "inactive");
          processorDiagnostics.voiceActivity =
            analysis.speechProbability >= 0.58 ? "active" : "inactive";
          processorDiagnostics.processingMode = analysis.mode;
          processorDiagnostics.doubleTalkDetected = analysis.mode === "double_talk";
          processorDiagnostics.remoteEchoDetected = analysis.mode === "echo";
          processorDiagnostics.speechProbability = analysis.speechProbability;
          processorDiagnostics.remoteReferenceLevel = analysis.remoteLevel;
          processorDiagnostics.speechProtection = analysis.protectionActive ? "active" : "inactive";
          processorDiagnostics.rawProcessedMix = {
            raw: analysis.rawMix,
            processed: analysis.processedMix,
          };
          processorDiagnostics.processorOverruns = analysis.processorOverruns;
          processorDiagnostics.averageProcessingMs = analysis.averageProcessingMs;
          processorDiagnostics.maxProcessingMs = analysis.maxProcessingMs;
          currentSuppressionLevel = analysis.targetSuppression;
          if (activeProcessor && analysis.targetSuppression !== lastAppliedSuppressionLevel) {
            try {
              activeProcessor.core.setSuppressionLevel(analysis.targetSuppression);
              lastAppliedSuppressionLevel = analysis.targetSuppression;
              processorDiagnostics.currentSuppressionLevel = analysis.targetSuppression;
            } catch {
              fallbackToRaw("suppression_update_failed");
              return;
            }
          }
          publishDiagnostics(modeChanged || protectionChanged);
        };
      } catch {
        // Chromium/Electron versions without AudioWorklet keep the established
        // direct graph; the DeepFilter failure path still preserves raw audio.
        protectionWorklet = undefined;
        if (settings.isNoiseSuppressionEnabled) rawGain.connect(blendBus);
      }
    }
    if (settings.isNoiseSuppressionEnabled) {
      void createDeepFilterNode(context)
        .then((processor) => {
          if (disposed) {
            processor.core.destroy();
            return;
          }

          const gain = context.createGain();
          gain.gain.value = protectionWorklet ? 1 : 0;
          filtered.connect(processor.node);
          processor.node.connect(gain);
          if (protectionWorklet) gain.connect(protectionWorklet, 0, 1);
          else gain.connect(blendBus);
          activeProcessor = processor;
          processedGain = gain;
          processorDiagnostics.noiseProcessor = "deepfilter_active";
          lastAppliedSuppressionLevel = Math.round(currentSuppressionLevel);
          processor.core.setSuppressionLevel(lastAppliedSuppressionLevel);
          if (protectionWorklet) {
            protectionWorklet.port.postMessage({ type: "mix", adaptive: true });
          } else {
            const start = context.currentTime + DEEPFILTER_WARMUP_FRAMES / DEEPFILTER_SAMPLE_RATE;
            rawGain.gain.setTargetAtTime(0, start, PROCESSOR_CROSSFADE_SECONDS);
            gain.gain.setTargetAtTime(1, start, PROCESSOR_CROSSFADE_SECONDS);
            processorDiagnostics.rawProcessedMix = { raw: 0, processed: 1 };
          }
          processorDiagnostics.currentSuppressionLevel = lastAppliedSuppressionLevel;
          publishDiagnostics(true);
          resolveReady?.({ ...processorDiagnostics });
          resolveReady = undefined;

          processor.node.onprocessorerror = () => {
            fallbackToRaw("processor_runtime_error");
          };
        })
        .catch((error) => {
          if (disposed) return;
          fallbackToRaw(error instanceof Error ? error.message : "processor_initialization_failed");
        });
    } else {
      resolveReady?.({ ...processorDiagnostics });
      resolveReady = undefined;
    }

    return {
      stream: destination.stream,
      inputStream,
      processorDiagnostics,
      ready,
      onDiagnostics: (listener) => {
        diagnosticsListeners.add(listener);
        listener({ ...processorDiagnostics });
        return () => diagnosticsListeners.delete(listener);
      },
      setSendVolume: (volume) => {
        if (disposed) return;
        const normalized = Math.max(0.5, Math.min(1.5, Number.isFinite(volume) ? volume : 1));
        const now = context.currentTime;
        outputGain.gain.cancelScheduledValues(now);
        outputGain.gain.setTargetAtTime(normalized, now, 0.018);
      },
      getSendVolume: () => outputGain.gain.value,
      setVoiceEnhancement,
      setNoiseSuppressionStrength: (strength) => {
        if (disposed) return false;
        const profile = ROOM_SUPPRESSION_PROFILES[strength ?? "auto"];
        currentSuppressionLevel = profile.noise;
        if (protectionWorklet) {
          protectionWorklet.port.postMessage({ type: "suppression-profile", ...profile });
        } else if (activeProcessor && processorDiagnostics.noiseProcessor === "deepfilter_active") {
          try {
            activeProcessor.core.setSuppressionLevel(profile.noise);
            lastAppliedSuppressionLevel = profile.noise;
            processorDiagnostics.currentSuppressionLevel = profile.noise;
            publishDiagnostics(true);
          } catch {
            fallbackToRaw("suppression_update_failed");
            return false;
          }
        }
        return true;
      },
      dispose: () => {
        disposed = true;
        removeInputLossListener?.();
        resolveReady?.({ ...processorDiagnostics });
        resolveReady = undefined;
        diagnosticsListeners.clear();
        if (remoteReferenceTimer !== undefined) window.clearInterval(remoteReferenceTimer);
        remoteReferenceTimer = undefined;
        if (inputOverloadTimer !== undefined) window.clearInterval(inputOverloadTimer);
        inputOverloadTimer = undefined;
        if (activeProcessor) {
          activeProcessor.node.onprocessorerror = null;
          activeProcessor.node.disconnect();
          activeProcessor.core.destroy();
        }
        processedGain?.disconnect();
        protectionWorklet?.disconnect();
        protectionMonitorSilence?.disconnect();
        rawDelay?.disconnect();
        rawGain.disconnect();
        rawInputAnalyser.disconnect();
        rawInputMonitorSilence.disconnect();
        blendBus.disconnect();
        if (voiceShaper) {
          voiceShaper.worklet.onprocessorerror = null;
          voiceShaper.worklet.port.onmessage = null;
        }
        voiceShaper?.mudCut.disconnect();
        voiceShaper?.clarity.disconnect();
        voiceShaper?.worklet.disconnect();
        voiceWetGain.disconnect();
        voiceDryGain.disconnect();
        voiceOutput.disconnect();
        outputGain.disconnect();
        outputLimiter.disconnect();
        if (settings.stopInputOnDispose !== false) {
          inputStream.getTracks().forEach((track) => track.stop());
        }
        destination.stream.getTracks().forEach((track) => track.stop());
        void context.close().catch(() => undefined);
      },
    };
  } catch (error) {
    disposed = true;
    removeInputLossListener?.();
    if (remoteReferenceTimer !== undefined) window.clearInterval(remoteReferenceTimer);
    if (inputOverloadTimer !== undefined) window.clearInterval(inputOverloadTimer);
    if (settings.stopInputOnDispose !== false) {
      inputStream.getTracks().forEach((track) => track.stop());
    }
    await context.close().catch(() => undefined);
    throw error;
  }
};
