import type {
  AiAsrModelId,
  AiProcessingMode,
  AiTextProvider,
  AiTranscriptionProvider,
} from "./ai.types";
import type { WeatherEffectMode, WeatherLocationMode } from "./weather.types";
import type { QuickMessageSettings } from "./quick-message.types";
import type { AssistantStreamingModelId } from "../constants/assistant-streaming";

export type MicMonitorMode = "processed" | "raw";
// Keep legacy values readable during migration; current builds always normalize to 75 Hz.
export type LowCutFrequency = "75" | "off" | "90" | "120";
export type UiScale = 100 | 110 | 125;
export type BuiltInAvatarId =
  "fox" | "cat" | "duck" | "panda" | "corgi" | "capybara" | "penguin" | "otter" | "owl";
export type MicEqualizerGains = [number, number, number, number, number];

export interface AsrGameLexiconEntry {
  gameName: string;
  terms: string[];
}

export interface AppSettings {
  settingsSchemaVersion: number;
  profileSchemaVersion: number;
  profileId: string;
  nickname: string;
  roomName: string;
  avatarId: BuiltInAvatarId;
  /** Local account profile avatar preset. Kept separate from the room character avatar. */
  accountAvatarPresetId?: string;
  avatarPath?: string;
  hasCompletedProfileSetup: boolean;
  minimizeToTray: boolean;
  isFriendOnlineNotificationEnabled: boolean;
  hasSeenTrayNotice: boolean;
  recordingClipBeforeMs: number;
  recordingClipAfterMs: number;
  hasDismissedRecordingClipConsent: boolean;
  uiScale: UiScale;
  isHardwareAccelerationEnabled: boolean;
  isOverlayEnabled: boolean;
  preferredInputDeviceId?: string;
  audioDevicePresets?: import("../audio-device-presets").AudioDevicePreset[];
  audioDevicePresetShortcut?: string;
  phoneMicMode?: "wifi" | "usb" | "web";
  preferredOutputDeviceId?: string;
  microphoneSendVolume: number;
  speakerMasterVolume: number;
  isFriendLoudnessBalanceEnabled: boolean;
  isBackgroundAudioBalanceEnabled?: boolean;
  backgroundAudioBalanceShortcut?: string;
  micEqualizerGains: MicEqualizerGains;
  lowCutFrequency: LowCutFrequency;
  globalMuteShortcut: string;
  phoneModeShortcut?: string;
  phoneModeTrigger?: "hold" | "toggle";
  pushToTalkShortcut: string;
  recordingMarkerShortcut: string;
  recordingSaveDirectory?: string;
  recordingLibraryQuotaGb: number;
  isRecordingWasteAutoCleanupEnabled: boolean;
  isStorageAutoCleanupEnabled?: boolean;
  isRecordingShortAutoCleanupEnabled?: boolean;
  aiAsrModel: AiAsrModelId;
  /** Personal, local-only game vocabulary used when the recording game matches. */
  aiAsrGameLexicon?: AsrGameLexiconEntry[];
  aiTranscriptionProvider?: AiTranscriptionProvider;
  assistantStreamingModel?: AssistantStreamingModelId;
  isAiCloudLocalAssistEnabled?: boolean;
  aiCloudLocalAsrModel?: AiAsrModelId;
  aiTextModelPreset?: "cloud" | "glm" | "deepseek" | "custom";
  aiOrganizerProvider: AiTextProvider;
  aiRoomAskProvider: AiTextProvider;
  aiProcessingMode: AiProcessingMode;
  isAiAutoOrganizeEnabled: boolean;
  /** Opt-in: publish completed summaries to the recording's matching room only. */
  isAiAutoUploadEnabled?: boolean;
  isNoiseSuppressionEnabled: boolean;
  noiseSuppressionStrength?: "auto" | "low" | "strong";
  isEchoCancellationEnabled: boolean;
  isAutoGainControlEnabled: boolean;
  isVoiceEnhancementEnabled: boolean;
  isPushToTalkEnabled: boolean;
  isMutedSpeechReminderEnabled?: boolean;
  isAutoRecordOnJoinEnabled: boolean;
  isRecordingAutoGameMarkerEnabled?: boolean;
  micMonitorMode: MicMonitorMode;
  relayServerUrl?: string;
  isDeveloperModeEnabled: boolean;
  memberVolumes: Record<string, number>;
  soundVolume: number;
  isSystemNotificationEnabled: boolean;
  isGameDetectionEnabled: boolean;
  isRiftKitAutoLaunchEnabled?: boolean;
  isDynamicWeatherEnabled: boolean;
  weatherLocationMode: WeatherLocationMode;
  weatherManualCity: string;
  isSystemWeatherLocationEnabled: boolean;
  weatherEffectMode: WeatherEffectMode;
  isUiSoundEnabled: boolean;
  quickMessages: QuickMessageSettings;
  isBackgroundUpdateCheckEnabled: boolean;
  lastCollectionViewedAt?: string;
  collectionViewedAtByRoom?: Partial<Record<string, string>>;
  hasInitializedCollectionReadState: boolean;
  isAutoDownloadUpdateEnabled?: boolean;
  isAutoInstallUpdateEnabled?: boolean;
  lastUpdateCheckAt?: string;
  lastUpdateVersionSeen?: string;
  lastReleaseNotesVersionSeen?: string;
  lastDailyRoomReportSeen?: Partial<Record<string, string>>;
}

export interface RelayStatusSnapshot {
  serverUrl?: string;
  isConfigured: boolean;
  isReachable: boolean;
  isHealthReachable?: boolean;
  isWebSocketReachable?: boolean;
  protocolVersion?: string;
  buildNumber?: string;
  packageVersion?: string;
  uptime?: number;
  activeRooms?: number;
  connectedPeers?: number;
  latencyMs?: number;
  turnConfigured?: boolean;
  droppedRealtimeMessages?: number;
  occupiedAvatarIds?: BuiltInAvatarId[];
  hasVersionMismatch?: boolean;
  lastCheckedAt?: string;
  message: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion?: string;
  hasUpdate: boolean;
  forceUpdate?: boolean;
  minSupportedVersion?: string;
  releaseNotes?: string;
  canAutoInstall?: boolean;
  checkedAt: string;
  releaseUrl: string;
  message: string;
}

export interface UpdateStatus {
  phase:
    | "idle"
    | "checking"
    | "available"
    | "downloading"
    | "downloaded"
    | "ready_to_restart"
    | "installing"
    | "error";
  message: string;
  /** True when a background download is waiting for realtime activity to become idle. */
  deferred?: boolean;
  percent?: number;
  bytesPerSecond?: number;
  latestVersion?: string;
  forceUpdate?: boolean;
}

export interface NetworkStatusSnapshot {
  relay?: RelayStatusSnapshot;
  update?: UpdateCheckResult;
}

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
}
