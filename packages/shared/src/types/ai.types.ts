export type AiAsrModelId =
  | "qwen3-asr-1.7b-force"
  | "qwen3-asr-0.6b-force"
  | "fun-asr-nano-2512"
  | "glm-asr-nano-2512"
  | "fireredasr2-aed"
  | "paraformer-zh"
  | "moss-transcribe-diarize-0.9b-q8_0"
  | "ark-asr-3b-q8_0";

/** Initial selection for new profiles; existing saved choices remain authoritative. */
export const DEFAULT_AI_ASR_MODEL_ID: AiAsrModelId = "qwen3-asr-0.6b-force";
/** Cloud assistance uses acoustic alignment; legacy running Paraformer tasks may finish. */
export const DEFAULT_CLOUD_LOCAL_ASR_MODEL_ID = "qwen3-asr-0.6b-force" as const;

export const AI_ASR_MODEL_NAMES: Record<AiAsrModelId, string> = {
  "qwen3-asr-1.7b-force": "Qwen3-ASR-1.7B + ForcedAligner",
  "qwen3-asr-0.6b-force": "Qwen3-ASR-0.6B + ForcedAligner",
  "fun-asr-nano-2512": "Fun-ASR-Nano-2512",
  "glm-asr-nano-2512": "GLM-ASR-Nano-2512",
  "fireredasr2-aed": "FireRedASR2-AED",
  "paraformer-zh": "Paraformer-zh + FSMN-VAD + CT-punc",
  "moss-transcribe-diarize-0.9b-q8_0": "MOSS 0.9B（Q8）",
  "ark-asr-3b-q8_0": "ARK-ASR-3B Q8_0",
};

/** Presentation only: never removes an installed model or changes a saved model ID. */
export const AI_ASR_MODEL_GROUPS: ReadonlyArray<{ label: string; ids: readonly AiAsrModelId[] }> = [
  { label: "主力模型", ids: ["qwen3-asr-0.6b-force", "paraformer-zh", "qwen3-asr-1.7b-force"] },
  {
    label: "历史与兼容模型",
    ids: [
      "moss-transcribe-diarize-0.9b-q8_0",
      "glm-asr-nano-2512",
      "fun-asr-nano-2512",
      "fireredasr2-aed",
    ],
  },
  { label: "高级实验", ids: ["ark-asr-3b-q8_0"] },
];

export type AiAsrProductClass = "high_accuracy" | "high_speed";

/** Product grouping only. Benchmark validity and ranking remain model-independent. */
export const AI_ASR_PRODUCT_CLASSES: Record<AiAsrModelId, AiAsrProductClass> = {
  "ark-asr-3b-q8_0": "high_accuracy",
  "fireredasr2-aed": "high_accuracy",
  "fun-asr-nano-2512": "high_accuracy",
  "glm-asr-nano-2512": "high_accuracy",
  "qwen3-asr-1.7b-force": "high_accuracy",
  "moss-transcribe-diarize-0.9b-q8_0": "high_speed",
  "paraformer-zh": "high_speed",
  "qwen3-asr-0.6b-force": "high_speed",
};

export type AiSupportModelId = "qwen3-forced-aligner-0.6b";

export type AiOrganizerModelId = "qwen35-4b" | "qwen36-35b-a3b-nvfp4";

export type AiModelId = AiAsrModelId | AiSupportModelId | AiOrganizerModelId;

export type AiModelPhase =
  | "not_installed"
  | "queued"
  | "checking"
  | "downloading"
  | "verifying"
  | "preparing"
  | "paused"
  | "installed"
  | "error";

export type AiModelAction = "download" | "repair" | "pause" | "resume" | "delete";

export type AiModelFailureKind = "download" | "network" | "disk" | "integrity" | "access";

export type AiProcessingMode = "after_game" | "low_resource" | "immediate" | "manual";

export type AiTextProvider = "cloud" | "local" | "custom";
export type AiTranscriptionProvider = "cloud" | "local" | "custom";

export interface AiTranscriptionProviderInput {
  provider: "cloud" | "custom";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface AiTranscriptionProviderStatus {
  cloudErrorCode?: string;
  customConfigUnreadable?: boolean;
  cloudConfigured: boolean;
  customConfigured: boolean;
  customBaseUrl?: string;
  customModel?: string;
}

export interface AiCustomProviderInput {
  baseUrl: string;
  model: string;
  /** Empty keeps the encrypted key that is already stored on this computer. */
  apiKey?: string;
}

export interface AiCustomProviderStatus {
  configured: boolean;
  baseUrl?: string;
  model?: string;
  hasApiKey: boolean;
}

export interface AiHuggingFaceAccessInput {
  token: string;
}

export interface AiHuggingFaceAccessStatus {
  configured: boolean;
}

export interface AiRuntimePressure {
  inVoiceRoom: boolean;
  /** Optional for older clients that do not report recording pressure. */
  recordingActive?: boolean;
  screenSharing: boolean;
  peerRecovering: boolean;
  latencyMs: number;
  packetLossPercent: number;
  rendererMemoryPressure: boolean;
  updatedAt: number;
}

export interface AiModelStatus {
  id: AiModelId;
  category: "asr" | "support" | "organizer";
  name: string;
  purpose: string;
  repository: string;
  approximateBytes: number;
  phase: AiModelPhase;
  userInstalled: boolean;
  activeRevision?: string;
  pendingRevision?: string;
  downloadedBytes: number;
  totalBytes: number;
  progress: number;
  bytesPerSecond?: number;
  errorMessage?: string;
  failureKind?: AiModelFailureKind;
  updateInProgress: boolean;
  runtimeReady: boolean;
  runtimeMessage?: string;
  /** Shared components required before this model can run. */
  dependencies?: AiSupportModelId[];
  /** Shared components that improve output when already installed, but never block this model. */
  optionalDependencies?: AiSupportModelId[];
  /** Concise hardware warning shown without silently changing the official runtime. */
  hardwareNote?: string;
  hardwareFit?: { blocked: boolean; message: string };
  /** Inference backend used by organizer models. */
  inferenceBackend?: "builtin" | "freetoken";
  /** Live sidecar information. Missing when the model is stopped or not installed. */
  runtimeMetrics?: AiLocalLlmRuntimeMetrics;
}

export interface AiLocalLlmRuntimeMetrics {
  provider: "freetoken";
  phase: "missing" | "stopped" | "starting" | "loading" | "ready" | "running" | "error";
  version?: string;
  modelRevision?: string;
  processId?: number;
  loadTimeMs?: number;
  gpuMemoryMb?: number;
  ramMemoryMb?: number;
  tokensPerSecond?: number;
  updatedAt: string;
}

export interface AiTaskSchedulerStatus {
  denials?: {
    total: number;
    byReason: Record<string, number>;
    lastReason?: string;
    lastAt?: number;
  };
  processingMode: AiProcessingMode;
  gameActive: boolean;
  recordingActive?: boolean;
  downloadsThrottled: boolean;
  aiTasksPausedForGame: boolean;
  realtimePressureHigh: boolean;
  pressureReason?: string;
  qwenLoaded: boolean;
  queuedTasks: number;
  runningTask?: string;
  computeActiveKind?: AiTaskKind;
  computeActivePhase?: "running" | "stopping";
  computeStoppingReason?:
    | "cancelled"
    | "recording_priority"
    | "realtime_pressure"
    | "manual_only"
    | "waiting_for_game_to_finish";
  computeWaiting?: number;
}

export interface AiVoiceMemorySnapshot {
  /** Whole-operation lock; includes cloud tasks and cancellation cleanup. */
  modelConfigurationBusy?: boolean;
  models: AiModelStatus[];
  scheduler: AiTaskSchedulerStatus;
  checkedAt: string;
}

export type AiTaskKind =
  "transcription" | "summary" | "chapters" | "question" | "highlights" | "marker_titles";

export interface AiTaskCheckpoint {
  taskId: string;
  recordingId: string;
  kind: AiTaskKind;
  completedUnits: number;
  totalUnits: number;
  unitDurationMs?: number;
  /** Invalidates partial results when the local inference pipeline changes incompatibly. */
  pipelineVersion?: number;
  /** Prevents a resumed recording from mixing transcripts produced by different ASR models. */
  asrModelId?: AiAsrModelId;
  updatedAt: string;
}

export type AiConfidence = "high" | "medium" | "pending";

export interface VoiceMemorySpeaker {
  speakerId: string;
  memberId?: string;
  nickname?: string;
  displayNameSnapshot?: string;
  confidence: AiConfidence;
  manuallyConfirmed?: boolean;
}

/** Exact word/character timing returned by a native aligner. */
export interface VoiceMemoryTranscriptWord {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
}

export interface VoiceMemoryTranscriptSegment {
  id: string;
  recordingId: string;
  startMs: number;
  endMs: number;
  text: string;
  speakerId: string;
  memberId?: string;
  nickname?: string;
  displayNameSnapshot?: string;
  confidence: AiConfidence;
  /** Preserves word-level alignment while the segment text stays sentence-readable. */
  words?: VoiceMemoryTranscriptWord[];
  /** Identifies the provider and exact inference chunk that produced this segment. */
  sourceModel?: AiAsrModelId;
  sourceChunkId?: string;
  /** A chunk boundary is not a sentence or word alignment. Missing on legacy records. */
  timestampPrecision?: "chunk";
  /** Stable raw-provider segment id retained for comparison/debug exports. */
  rawSegmentId?: string;
  /** Serialized provider segments retained alongside normalized text. */
  rawSegments?: string[];
  /** Fusion retains acoustic anchors; unresolved differences remain explicitly marked. */
  fusionUncertain?: boolean;
  fusionEstimated?: boolean;
  /** Original sentence retained after bounded provider attempts; never presented as corrected. */
  fusionReviewReason?:
    "provider_invalid_json" | "provider_invalid_response" | "provider_content_rejected";
}

export interface VoiceMemoryChapter {
  id: string;
  startMs: number;
  title: string;
  description?: string;
}

export interface VoiceMemoryHighlight {
  id: string;
  title: string;
  startMs: number;
  endMs: number;
  description: string;
  transcriptSegmentIds: string[];
  exportable: boolean;
}

export interface VoiceMemoryMarkerTitle {
  markerId: string;
  offsetMs: number;
  title: string;
  userEdited?: boolean;
}

export type VoiceMemoryTimelineKind =
  | "marker"
  | "chapter"
  | "highlight"
  | "member_joined"
  | "member_left"
  | "game_changed"
  | "screen_share_started"
  | "screen_share_stopped";

export interface VoiceMemoryTimelineEntry {
  id: string;
  kind: VoiceMemoryTimelineKind;
  offsetMs: number;
  endMs?: number;
  title: string;
  detail?: string;
}

export interface VoiceMemorySummaryPoint {
  text: string;
  sourceStartMs?: number;
  sourceSegmentIds?: string[];
}

export interface VoiceMemoryOrganizationTopic {
  id: string;
  title: string;
  description?: string;
  startMs: number;
  endMs: number;
  speakerIds: string[];
  sourceSegmentIds: string[];
}

export interface VoiceMemoryOrganizationMoment {
  id: string;
  title: string;
  description: string;
  startMs: number;
  endMs: number;
  speakerIds: string[];
  sourceSegmentIds: string[];
}

export interface VoiceMemoryOrganizationParticipant {
  speakerId: string;
  nickname?: string;
  description?: string;
  speakingSharePercent?: number;
  sourceSegmentIds: string[];
}

export const RECORDING_ORGANIZATION_PIPELINE_VERSION = 9;

export interface VoiceMemoryOrganizationResult {
  description: string;
  summary: VoiceMemorySummaryPoint[];
  topics: VoiceMemoryOrganizationTopic[];
  timeline: VoiceMemoryOrganizationMoment[];
  highlights: VoiceMemoryOrganizationMoment[];
  funnyMoments: VoiceMemoryOrganizationMoment[];
  importantInformation: VoiceMemoryOrganizationMoment[];
  participants: VoiceMemoryOrganizationParticipant[];
  keywords: string[];
}

export type VoiceMemoryOrganizationChunkStatus =
  "pending" | "running" | "completed" | "failed" | "unrecoverable";

export interface OrganizationRetryState {
  attempts: number;
  status: VoiceMemoryOrganizationChunkStatus;
  errorMessage?: string;
  value?: unknown;
}

export interface VoiceMemoryOrganizationChunk {
  id: string;
  index: number;
  startMs: number;
  endMs: number;
  sourceSegmentIds: string[];
  /** Hash of the actual normalized source rows; IDs/timing alone cannot validate corrected text. */
  sourceSignature?: string;
  estimatedInputTokens: number;
  status: VoiceMemoryOrganizationChunkStatus;
  attempts: number;
  result?: VoiceMemoryOrganizationResult;
  errorMessage?: string;
  updatedAt: string;
}

export interface VoiceMemoryOrganizationMetrics {
  modelName: string;
  modelRevision: string;
  quantization: "NVFP4";
  provider: "freetoken";
  providerVersion?: string;
  modelLoadTimeMs?: number;
  inputTokens: number;
  outputTokens: number;
  prefillTimeMs?: number;
  ttftMs?: number;
  outputTokensPerSecond?: number;
  totalElapsedMs: number;
  peakVramMb?: number;
  peakRamMb?: number;
  oomCount: number;
  retryCount: number;
  chunkCount: number;
  interrupted: boolean;
  errors: string[];
}

export interface VoiceMemoryOrganizationRun {
  pipelineVersion: number;
  modelId: AiOrganizerModelId | "cloud" | "custom";
  modelRevision: string;
  status: "pending" | "running" | "completed" | "paused" | "failed" | "unrecoverable";
  reductionRetries?: Record<string, OrganizationRetryState>;
  completedChunks: number;
  chunks: VoiceMemoryOrganizationChunk[];
  finalResult?: VoiceMemoryOrganizationResult;
  metrics?: VoiceMemoryOrganizationMetrics;
  startedAt: string;
  updatedAt: string;
}

export interface VoiceMemoryOrganizationPublication {
  status: "published" | "failed";
  roomId: string;
  reportDate: string;
  publishedAt: string;
  serverRevision?: number;
  errorCode?: string;
}

export interface VoiceMemoryTranscriptionModel {
  id: AiAsrModelId | "siliconflow-sensevoice-small" | "custom-asr-api";
  name: string;
  /** Exact downloaded revision used when the runtime reported one. */
  version?: string;
}

export interface VoiceMemoryTranscriptionVariant {
  model: VoiceMemoryTranscriptionModel;
  transcript: VoiceMemoryTranscriptSegment[];
  speakers: VoiceMemorySpeaker[];
  pipelineVersion?: number;
  /** Sum of the native ASR runtime windows used to produce this variant. */
  transcriptionElapsedMs?: number;
  /** Durable coverage and recovery metrics for long-running or comparison transcriptions. */
  transcriptionStats?: VoiceMemoryTranscriptionStats;
  /** Per-unit durable state used to resume a long recording without skipping failed windows. */
  transcriptionUnits?: VoiceMemoryTranscriptionUnit[];
  /** Benchmark metadata captured for this concrete run. Missing on legacy results. */
  benchmark?: VoiceMemoryBenchmarkRunMetadata;
  updatedAt: string;
}

/** Explicit, local-only context for this recording; no historical game state is inferred. */
export interface VoiceMemoryLocalAsrContext {
  gameName?: string;
  terms: string[];
}

export type VoiceMemoryTranscriptionUnitStatus = "pending" | "running" | "completed" | "failed";

export type VoiceMemoryTranscriptionOutputStatus =
  | "normal"
  | "vad_silence"
  | "quiet_audio_uncertain"
  | "empty_output_on_speech"
  | "abnormal_output"
  | "repetition_loop";

export interface VoiceMemoryCommonVadResult {
  hasSpeech: boolean;
  speechDurationMs: number;
  silenceDurationMs: number;
  activeFrameRatio: number;
  peak: number;
}

export interface VoiceMemoryTranscriptionTiming {
  preflightTimeMs?: number;
  resourceProbeTimeMs?: number;
  loadTimeMs?: number;
  providerImportTimeMs?: number;
  modelInitializationTimeMs?: number;
  workerStartupTimeMs?: number;
  conversionTimeMs?: number;
  vadTimeMs?: number;
  inferenceTimeMs?: number;
  alignmentTimeMs?: number;
  postprocessTimeMs?: number;
  mergeTimeMs?: number;
  saveTimeMs?: number;
  releaseTimeMs?: number;
  workerRoundTripTimeMs?: number;
  unaccountedTimeMs?: number;
  totalTimeMs?: number;
}

export interface VoiceMemoryTranscriptionResourceUsage {
  device?: string;
  /** Runtime-reported inference backend, separate from the selected device. */
  backend?: string;
  quantization?: string;
  dtype?: string;
  modelFileSizeBytes?: number;
  gpuMemoryBeforeLoadMb?: number;
  gpuMemoryAfterLoadMb?: number;
  gpuPeakMemoryMb?: number;
  gpuMemoryAfterReleaseMb?: number;
  memoryAfterWorkerExitMb?: number;
  ramPeakMb?: number;
  oomCount?: number;
  workerCrashCount?: number;
  resourceReleaseSucceeded?: boolean;
  possibleResourceLeak?: boolean;
  releaseRequestedAt?: string;
  workerExitedAt?: string;
  releaseSampleDelayMs?: number;
}

export interface VoiceMemoryTranscriptionAttempt {
  attempt: number;
  startedAt: string;
  completedAt: string;
  outcome: "success" | "runtime_error" | "output_anomaly";
  errorCode?: string;
  errorMessage?: string;
  stderr?: string;
  exitCode?: number;
  outputStatus?: VoiceMemoryTranscriptionOutputStatus;
  rawText?: string;
  rawRuntimeOutput?: string;
  elapsedMs?: number;
  timing?: VoiceMemoryTranscriptionTiming;
}

export interface VoiceMemoryTranscriptionUnit {
  /** Stable within one recording/model/pipeline, so a restart can safely upsert the same unit. */
  unitId: string;
  /** Hash of source identity and file metadata, not a cryptographic content digest. */
  sourceFingerprint?: string;
  modelId: AiAsrModelId;
  pipelineVersion?: number;
  index: number;
  startMs: number;
  endMs: number;
  speakerId?: string;
  status: VoiceMemoryTranscriptionUnitStatus;
  attempts: number;
  retryCount: number;
  attemptHistory?: VoiceMemoryTranscriptionAttempt[];
  processedAudioMs: number;
  coveredAudioMs: number;
  segmentCount: number;
  /** True only when the local runtime reported receiving context for this unit. */
  contextApplied?: boolean;
  /** Common, model-independent speech detector result for this exact time range. */
  commonVad?: VoiceMemoryCommonVadResult;
  /** Distinguishes true silence from an empty/abnormal model output. */
  outputStatus?: VoiceMemoryTranscriptionOutputStatus;
  anomalyTypes?: Array<"repetition_loop" | "abnormal_output">;
  timing?: VoiceMemoryTranscriptionTiming;
  resourceUsage?: VoiceMemoryTranscriptionResourceUsage;
  /** JSON snapshot of the runtime result/error, retained for comparison/debug export. */
  rawRuntimeOutput?: string;
  normalizedSegmentIds?: string[];
  stage?: VoiceMemoryProcessingStage;
  errorCode?: string;
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  heartbeatAt?: string;
  updatedAt: string;
}

export interface VoiceMemoryUnexaminedRange {
  memberId: string;
  displayName: string;
  startMs: number;
  endMs: number;
}

export interface VoiceMemoryTranscriptionStats {
  audioDurationMs: number;
  /** Audio windows that completed without a runtime error, including silence-only windows. */
  processedAudioMs: number;
  /** Audio windows with a trustworthy result; failed windows are excluded. */
  coveredAudioMs: number;
  totalUnits: number;
  completedUnits: number;
  pendingUnits?: number;
  runningUnits?: number;
  failedUnits: number;
  retryCount: number;
  segmentCount: number;
  speakerCount: number;
  /** Number of units that produced a trustworthy result; failed units are excluded. */
  successfulUnits?: number;
  /** Number of units that completed with no speech/result, distinct from a runtime failure. */
  silenceUnits?: number;
  vadSilenceUnits?: number;
  speechUnits?: number;
  speechWithOutputUnits?: number;
  emptyOutputOnSpeechUnits?: number;
  repetitionLoopCount?: number;
  abnormalOutputCount?: number;
  hallucinationSuspectedCount?: number;
  /** Conservative review signal. This is never, by itself, proof that a model output is invalid. */
  suspectedOmissionCount?: number;
  /** Continuous member-track time outside the scheduled source plan; not a speech estimate. */
  unexaminedParticipantAudioMs?: number;
  unexaminedParticipantAudioRanges?: VoiceMemoryUnexaminedRange[];
  unexaminedRangesTruncated?: boolean;
  /** Scheduler terminal progress; not a claim about recognition quality. */
  taskProgressPercent?: number;
  /** Sum of scheduled audio unit durations, including continuous participant tracks. */
  scheduledSpeechMs?: number;
  /** Successfully processed scheduled audio divided by scheduled audio. */
  processedSpeechPercent?: number;
  /** Scheduled track duration divided by clip duration, clamped to 100%; not speech occupancy. */
  speechRatioPercent?: number;
  /** Legacy clip occupancy: processed scheduled speech divided by the selected clip duration. */
  processedPercent?: number;
  /** Approximate share of detected audio activity in units that produced usable output. */
  speechCoveragePercent?: number;
  /** Written only after the final durable result has been saved. */
  finalResultSaved?: boolean;
  /** User-facing terminal state for exports and diagnostics. */
  terminationReason?:
    "completed" | "partial" | "no_speech" | "paused" | "cancelled" | "failed" | "stalled";
  lastErrorStage?: VoiceMemoryProcessingStage;
  inferenceElapsedMs?: number;
  conversionElapsedMs?: number;
  preflightElapsedMs?: number;
  resourceProbeElapsedMs?: number;
  loadElapsedMs?: number;
  providerImportElapsedMs?: number;
  modelInitializationElapsedMs?: number;
  workerStartupElapsedMs?: number;
  vadElapsedMs?: number;
  alignmentElapsedMs?: number;
  postprocessElapsedMs?: number;
  mergeElapsedMs?: number;
  saveElapsedMs?: number;
  releaseElapsedMs?: number;
  unaccountedElapsedMs?: number;
  totalElapsedMs?: number;
  resourceUsage?: VoiceMemoryTranscriptionResourceUsage;
  lastChunkOffsetMs?: number;
  lastHeartbeatAt?: string;
}

export type VoiceMemoryBenchmarkMode = "smoke" | "standard" | "long";

export interface VoiceMemoryBenchmarkClip {
  /** Backward-compatible local clip range. */
  startMs: number;
  endMs: number;
  /** Real position in the source recording. */
  sourceStartMs?: number;
  sourceEndMs?: number;
  /** Position inside the extracted benchmark clip. */
  clipLocalStartMs?: number;
  clipLocalEndMs?: number;
  groundTruthText?: string;
  importantKeywords?: string[];
}

export interface VoiceMemoryBenchmarkEnvironment {
  gpu?: string;
  gpuTotalVramMb?: number;
  cpu?: string;
  ramMb?: number;
  os?: string;
  cudaVersion?: string;
  pytorchVersion?: string;
  appVersion?: string;
  gitCommit?: string;
  pipelineVersion?: number;
  adapterVersion?: string;
}

export interface VoiceMemoryBenchmarkRunMetadata {
  mode?: VoiceMemoryBenchmarkMode;
  clips?: VoiceMemoryBenchmarkClip[];
  environment?: VoiceMemoryBenchmarkEnvironment;
}

export type VoiceMemoryBenchmarkResultStatus =
  | "success"
  | "not_started"
  | "partial"
  | "interrupted"
  | "failed"
  | "cancelled"
  | "paused"
  | "incomplete";

export type VoiceMemoryBenchmarkDataValidity =
  | "valid_complete"
  | "valid_with_review"
  | "valid_partial"
  | "incomplete"
  | "invalid_not_started"
  | "invalid_status_conflict"
  | "invalid_runtime_error"
  | "invalid_output_anomaly";

export type VoiceMemoryBenchmarkRankingEligibility = boolean | "partial_reference";

export interface VoiceMemoryRecord {
  schemaVersion: 1;
  recordingId: string;
  filePath: string;
  roomId?: string;
  roomName?: string;
  createdAt: string;
  updatedAt: string;
  phase: "idle" | "transcribing" | "organizing" | "ready" | "paused" | "error";
  progress: number;
  taskId?: string;
  taskStatus?: VoiceMemoryTaskStatus;
  processingStage?: VoiceMemoryProcessingStage;
  /** Original per-record organization choice for recovery. Missing legacy consent means false. */
  autoOrganizeRequested?: boolean;
  diagnostic?: VoiceMemoryTaskDiagnostic;
  organizedAt?: string;
  /** Native recording catalog time, independent of when AI processing was started. */
  recordedAt?: string;
  /** Recognition pipeline that produced the persisted transcript. Missing means legacy output. */
  transcriptionPipelineVersion?: number;
  /** ASR model that produced this transcript; independent from the model currently selected. */
  transcriptionModel?: VoiceMemoryTranscriptionModel;
  localAsrContext?: VoiceMemoryLocalAsrContext;
  localAsrAutoGameContext?: boolean;
  /** Per-model A/B results. The active variant is also mirrored in transcript/speakers. */
  transcriptionVariants?: Partial<
    Record<
      AiAsrModelId | "siliconflow-sensevoice-small" | "custom-asr-api",
      VoiceMemoryTranscriptionVariant
    >
  >;
  /** Original text snapshots retained before an explicit restart replaces a model result. */
  transcriptionOriginalHistory?: Array<{
    id: string;
    archivedAt: string;
    model?: VoiceMemoryTranscriptionModel;
    transcript: VoiceMemoryTranscriptSegment[];
    speakers: VoiceMemorySpeaker[];
  }>;
  /** Effective ASR runtime time; pauses, queueing, conversion and organization are excluded. */
  transcriptionElapsedMs?: number;
  /** Durable coverage and recovery metrics for long-running or comparison transcriptions. */
  transcriptionStats?: VoiceMemoryTranscriptionStats;
  /** Durable per-chunk manifest; unlike completedUnits this preserves gaps and failures. */
  transcriptionUnits?: VoiceMemoryTranscriptionUnit[];
  /** Bounded automatic recovery persisted across application restarts. */
  remoteTranscriptionRetry?: { attempts: number; nextAttemptAt?: number };
  /** Original API replies, retained locally so parsing repairs do not require another upload. */
  remoteTranscription?: {
    /** Absent on legacy five-minute uploads. */
    partMs?: 30000 | 300000;
    modelId: "siliconflow-sensevoice-small" | "custom-asr-api";
    modelName?: string;
    baseUrl?: string;
    audioDurationMs: number;
    /** Present only for independent member tracks. IDs include immutable source file metadata. */
    sources?: Array<{
      id: string;
      startMs: number;
      durationMs: number;
      speakerId: string;
      displayNameSnapshot: string;
    }>;
    parts: Array<{
      sourceId?: string;
      startMs: number;
      durationMs: number;
      text: string;
      modelName: string;
      emptyRechecked?: boolean;
    }>;
  };
  /** Optional second local transcript; neither recognizer is silently merged into the other. */
  transcriptionAssist?: {
    status: "running" | "completed" | "failed" | "unavailable";
    cloudModelId: "siliconflow-sensevoice-small" | "custom-asr-api";
    localModelId: AiAsrModelId;
    errorCode?: string;
  };
  /** Corrected copy; cloud/local ASR originals remain in transcriptionVariants. */
  transcriptionFusion?: {
    status: "running" | "completed" | "failed";
    /** Missing on older results, which may contain unverified model-selected wording. */
    verificationPolicy?: "agreement-v1";
    sourceSignature: string;
    completedBatches: number;
    totalBatches: number;
    transcript: VoiceMemoryTranscriptSegment[];
    speakers: VoiceMemorySpeaker[];
    errorCode?: string;
  };
  /** Earlier visible fusion results retained when the active result is replaced. */
  transcriptionFusionHistory?: Array<{
    id: string;
    archivedAt: string;
    fusion: NonNullable<VoiceMemoryRecord["transcriptionFusion"]>;
  }>;
  /** Metadata for the active/saved benchmark run. */
  transcriptionBenchmark?: VoiceMemoryBenchmarkRunMetadata;
  errorMessage?: string;
  speakers: VoiceMemorySpeaker[];
  transcript: VoiceMemoryTranscriptSegment[];
  summary: VoiceMemorySummaryPoint[];
  chapters: VoiceMemoryChapter[];
  highlights: VoiceMemoryHighlight[];
  markerTitles: VoiceMemoryMarkerTitle[];
  timeline: VoiceMemoryTimelineEntry[];
  /** Resumable organization state for local, room cloud and custom providers. */
  organization?: VoiceMemoryOrganizationRun;
  organizationSinglePassRetry?: OrganizationRetryState;
  /** Explicit upload, or opt-in automatic upload, scoped to the original room. */
  organizationPublication?: VoiceMemoryOrganizationPublication;
}

/** Lightweight list row; transcript, raw provider output and diagnostics stay out of list IPC. */
export interface VoiceMemorySummary {
  recordingId: string;
  filePath: string;
  roomId?: string;
  roomName?: string;
  createdAt: string;
  updatedAt: string;
  phase: VoiceMemoryRecord["phase"];
  progress: number;
  taskStatus?: VoiceMemoryTaskStatus;
  processingStage?: VoiceMemoryProcessingStage;
  errorMessage?: string;
  transcriptionModel?: VoiceMemoryTranscriptionModel;
  transcriptCount: number;
  speakerCount: number;
  chapterCount: number;
  highlightCount: number;
  markerCount: number;
  transcriptionComplete: boolean;
  invalidResult: boolean;
}

export type VoiceMemoryTaskStatus = "pending" | "processing" | "success" | "failed";

export type VoiceMemoryProcessingStage =
  | "recording"
  | "audio_file"
  | "preprocess"
  | "convert"
  | "asr"
  | "transcript"
  | "storage"
  | "organize";

export interface VoiceMemoryTaskDiagnostic {
  taskId: string;
  status: VoiceMemoryTaskStatus;
  stage: VoiceMemoryProcessingStage;
  fileName: string;
  updatedAt: string;
  modelName?: string;
  modelVersion?: string;
  modelPath?: string;
  inputFormat?: string;
  asrInputFormat?: string;
  errorCode?: string;
  errorMessage?: string;
  runtimeMessage?: string;
}

export interface VoiceMemoryQuestionRequest {
  recordingId: string;
  question: string;
}

export interface VoiceMemoryGlobalQuestionRequest {
  question: string;
  roomId?: string;
}

export interface VoiceMemoryAnswer {
  text: string;
  sources: Array<{
    startMs: number;
    segmentId: string;
    quote: string;
    recordingId?: string;
    filePath?: string;
    /** Scope is stamped by the application, never accepted from model output. */
    roomId?: string;
    roomName?: string;
    createdAt?: string;
  }>;
}

export interface VoiceMemorySearchRequest {
  query: string;
  nickname?: string;
  roomId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export interface VoiceMemorySearchResult {
  recordingId: string;
  filePath: string;
  roomName?: string;
  createdAt: string;
  startMs: number;
  title: string;
  excerpt: string;
  score: number;
  kind: "transcript" | "chapter" | "marker" | "highlight";
}

export interface VoiceMemoryProcessRequest {
  recordingId: string;
  filePath: string;
  roomId?: string;
  roomName?: string;
  /** Populated from the native catalog, never trusted from the renderer. */
  recordedAt?: string;
  manual?: boolean;
  organize?: boolean;
  /** False runs Qwen organization from the saved transcript without invoking ASR again. */
  transcribe?: boolean;
  /** Discard the prior transcript/checkpoint and run recognition again from the beginning. */
  restartTranscription?: boolean;
  /** Rebuild a completed recap from its existing transcript on explicit request. */
  restartOrganization?: boolean;
  /** Re-run only these durable local ASR units, preserving their old transcript first. */
  retryUnitIds?: string[];
  /** Correct existing cloud/local originals without uploading audio or rerunning ASR. */
  fuse?: boolean;
  /** One-off model choice for A/B testing; does not change the global default. */
  asrModelId?: AiAsrModelId;
  /** Optional manual context used only by compatible local ASR. */
  localAsrContext?: VoiceMemoryLocalAsrContext;
  /** Opt-in: use only captured member/game history for this recording. */
  localAsrAutoGameContext?: boolean;
  /** Optional metadata for comparison runs; it never changes recognition parameters. */
  benchmark?: VoiceMemoryBenchmarkRunMetadata;
  markers?: Array<{ id: string; offsetMs: number; label?: string }>;
  speakingTimeline?: VoiceMemorySpeakingObservation[];
  taskId?: string;
}

export interface VoiceMemorySpeakingObservation {
  offsetMs: number;
  memberId: string;
  nickname: string;
  userId?: string;
  usernameSnapshot?: string;
  displayNameSnapshot?: string;
}

export interface AiAsrRuntimeStatus {
  modelId: AiAsrModelId;
  ready: boolean;
  executable?: string;
  message?: string;
  errorCode?: string;
  outputSource?: "stdout" | "stderr" | "file";
  modelName?: string;
  modelVersion?: string;
  modelPath?: string;
  runtimePhase?:
    "missing" | "stopped" | "preparing" | "loading" | "ready" | "running" | "paused" | "error";
  ffmpegPath?: string;
  asrInputFormat?: string;
}

export interface AiRuntimeStatus {
  /** Runtime selected for new and retried transcriptions. */
  asr: AiAsrRuntimeStatus;
  qwen: {
    ready: boolean;
    executable?: string;
    message?: string;
    errorCode?: string;
    workerPhase?: "stopped" | "starting" | "loading" | "ready" | "running" | "crashed";
    loaded?: boolean;
    processId?: number;
    queuedJobs?: number;
    lastError?: string;
  };
  lastTask?: VoiceMemoryTaskDiagnostic;
}
