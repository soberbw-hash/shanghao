import { randomUUID } from "node:crypto";
import { normalizeAudioDevicePresets } from "@private-voice/shared";
import {
  DEFAULT_ASSISTANT_STREAMING_MODEL,
  isAssistantStreamingModel,
} from "@private-voice/shared/constants/assistant-streaming";

import {
  DEFAULT_ROOM_NAME,
  OFFICIAL_RELAY_SERVER_URL,
  DEFAULT_QUICK_MESSAGE_MUSIC_PRESET_ID,
  DEFAULT_QUICK_MESSAGE_MUSIC_SLOTS,
  DEFAULT_QUICK_MESSAGE_SLOTS,
  DEFAULT_QUICK_MESSAGE_VOLUME,
  DEFAULT_AI_ASR_MODEL_ID,
  normalizeAsrGameLexicon,
  DEFAULT_CLOUD_LOCAL_ASR_MODEL_ID,
  AI_ASR_MODEL_NAMES,
  normalizeQuickMessageSlots,
  PROFILE_SCHEMA_VERSION,
  SETTINGS_SCHEMA_VERSION,
  isBuiltInAvatarId,
  isStoredRoomId,
  type AppSettings,
} from "@private-voice/shared";

import { normalizeRelayServerUrl } from "./relay-url";

export type RawSettings = Partial<AppSettings> & {
  settingsSchemaVersion?: number;
  colorTheme?: unknown;
  inputLevelThreshold?: unknown;
  isLowCutEnabled?: boolean;
  preferredSampleRate?: unknown;
  /** Legacy switch; recording loudness balance is now always enabled. */
  isRecordingLoudnessBalanceEnabled?: unknown;
};

export const defaultSettings: AppSettings = {
  settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
  profileSchemaVersion: PROFILE_SCHEMA_VERSION,
  profileId: "",
  nickname: "",
  roomName: DEFAULT_ROOM_NAME,
  avatarId: "fox",
  accountAvatarPresetId: undefined,
  avatarPath: undefined,
  hasCompletedProfileSetup: false,
  minimizeToTray: false,
  isFriendOnlineNotificationEnabled: true,
  hasSeenTrayNotice: false,
  recordingClipBeforeMs: 20_000,
  recordingClipAfterMs: 8_000,
  hasDismissedRecordingClipConsent: false,
  uiScale: 100,
  isHardwareAccelerationEnabled: true,
  isOverlayEnabled: true,
  preferredInputDeviceId: undefined,
  phoneMicMode: "web",
  preferredOutputDeviceId: undefined,
  microphoneSendVolume: 1,
  speakerMasterVolume: 1,
  isFriendLoudnessBalanceEnabled: true,
  isBackgroundAudioBalanceEnabled: true,
  micEqualizerGains: [0, 0, 0, 0, 0],
  lowCutFrequency: "75",
  globalMuteShortcut: "",
  pushToTalkShortcut: "Space",
  recordingMarkerShortcut: "F8",
  recordingSaveDirectory: undefined,
  recordingLibraryQuotaGb: 20,
  isRecordingWasteAutoCleanupEnabled: true,
  isStorageAutoCleanupEnabled: true,
  isRecordingShortAutoCleanupEnabled: true,
  aiAsrModel: DEFAULT_AI_ASR_MODEL_ID,
  aiAsrGameLexicon: [],
  aiTranscriptionProvider: "cloud",
  assistantStreamingModel: DEFAULT_ASSISTANT_STREAMING_MODEL,
  isAiCloudLocalAssistEnabled: true,
  aiCloudLocalAsrModel: DEFAULT_CLOUD_LOCAL_ASR_MODEL_ID,
  aiOrganizerProvider: "cloud",
  aiRoomAskProvider: "cloud",
  aiTextModelPreset: "cloud",
  aiProcessingMode: "after_game",
  isAiAutoOrganizeEnabled: true,
  isAiAutoUploadEnabled: false,
  isNoiseSuppressionEnabled: true,
  noiseSuppressionStrength: "auto",
  isEchoCancellationEnabled: true,
  isAutoGainControlEnabled: true,
  isVoiceEnhancementEnabled: true,
  isPushToTalkEnabled: false,
  isMutedSpeechReminderEnabled: true,
  isAutoRecordOnJoinEnabled: false,
  isRecordingAutoGameMarkerEnabled: true,
  micMonitorMode: "processed",
  relayServerUrl: OFFICIAL_RELAY_SERVER_URL,
  isDeveloperModeEnabled: false,
  memberVolumes: {},
  soundVolume: 0.72,
  isSystemNotificationEnabled: true,
  isGameDetectionEnabled: true,
  isRiftKitAutoLaunchEnabled: false,
  isDynamicWeatherEnabled: true,
  weatherLocationMode: "auto",
  weatherManualCity: "",
  isSystemWeatherLocationEnabled: true,
  weatherEffectMode: "standard",
  isUiSoundEnabled: true,
  quickMessages: {
    shortcutsEnabled: false,
    musicShortcutsEnabled: false,
    soundEnabled: true,
    soundVolume: DEFAULT_QUICK_MESSAGE_VOLUME,
    musicPresetId: DEFAULT_QUICK_MESSAGE_MUSIC_PRESET_ID,
    musicSlots: DEFAULT_QUICK_MESSAGE_MUSIC_SLOTS,
    slots: DEFAULT_QUICK_MESSAGE_SLOTS,
  },
  isBackgroundUpdateCheckEnabled: true,
  lastCollectionViewedAt: undefined,
  collectionViewedAtByRoom: undefined,
  hasInitializedCollectionReadState: false,
  lastUpdateCheckAt: undefined,
  lastUpdateVersionSeen: undefined,
  lastReleaseNotesVersionSeen: undefined,
  lastDailyRoomReportSeen: undefined,
};

export interface MigrationResult {
  settings: AppSettings;
  migrated: boolean;
  previousVersion: number;
}

const trimText = (value?: string): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const trimUnknownText = (value: unknown): string | undefined =>
  typeof value === "string" ? trimText(value) : undefined;

const normalizeCollectionViewedAtByRoom = (
  value: unknown,
): AppSettings["collectionViewedAtByRoom"] => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const result: NonNullable<AppSettings["collectionViewedAtByRoom"]> = {};
  for (const roomId of Object.keys(input).filter(isStoredRoomId)) {
    const candidate = trimUnknownText(input[roomId]);
    const timestamp = candidate && candidate.length <= 40 ? Date.parse(candidate) : NaN;
    if (Number.isFinite(timestamp)) result[roomId] = new Date(timestamp).toISOString();
  }
  return Object.keys(result).length > 0 ? result : undefined;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Account providers own the shape of their user ids. Supabase currently uses UUIDs,
// while CloudBase returns an opaque uid. Treat both as durable identities instead of
// regenerating a UUID every time settings are normalized.
const OPAQUE_ACCOUNT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,255}$/;

const normalizeProfileId = (value: unknown): string => {
  const candidate = trimUnknownText(value);
  return candidate && (UUID_PATTERN.test(candidate) || OPAQUE_ACCOUNT_ID_PATTERN.test(candidate))
    ? candidate
    : randomUUID();
};

const normalizeBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

const normalizeNumber = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;

const normalizeAvatarId = (value: unknown): AppSettings["avatarId"] => {
  if (value === "penguin") return "duck";
  if (value === "dog") return "corgi";
  return isBuiltInAvatarId(value) ? value : defaultSettings.avatarId;
};

const normalizeAccountAvatarPresetId = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const candidate = value.trim().toLowerCase();
  return /^[a-z0-9-]{1,64}$/.test(candidate) ? candidate : undefined;
};

const LEGACY_DEFAULT_QUICK_MESSAGE_VOLUME = 0.72;
const LEGACY_MIGRATED_QUICK_MESSAGE_VOLUME = 0.68;
// Profiles that predate saved slot arrays keep their former bindings. Only a
// profile without quick-message settings receives the newly curated defaults.
const LEGACY_QUICK_MESSAGE_SLOTS = [
  { presetId: undefined, shortcut: "Ctrl+Alt+1", enabled: false },
  { presetId: "legacy-shanghao", shortcut: "Ctrl+Alt+2", enabled: true },
  { presetId: "legacy-mic", shortcut: "Ctrl+Alt+3", enabled: true },
  { presetId: "legacy-wait", shortcut: "Ctrl+Alt+4", enabled: true },
  { presetId: "legacy-hear", shortcut: "Ctrl+Alt+5", enabled: true },
  { presetId: undefined, shortcut: "", enabled: false },
  { presetId: undefined, shortcut: "", enabled: false },
  { presetId: undefined, shortcut: "", enabled: false },
];
const LEGACY_QUICK_MESSAGE_MUSIC_SLOTS = [
  ...DEFAULT_QUICK_MESSAGE_MUSIC_SLOTS.slice(0, 3),
  { presetId: undefined, shortcut: "", enabled: false },
  { presetId: undefined, shortcut: "", enabled: false },
];

const normalizeQuickMessages = (
  value: unknown,
  previousSettingsVersion: number,
): AppSettings["quickMessages"] => {
  const hasSavedQuickMessages = Boolean(
    value && typeof value === "object" && !Array.isArray(value),
  );
  const raw = hasSavedQuickMessages ? (value as Record<string, unknown>) : {};
  const slots = normalizeQuickMessageSlots(
    Array.isArray(raw.slots)
      ? raw.slots
      : hasSavedQuickMessages
        ? LEGACY_QUICK_MESSAGE_SLOTS
        : undefined,
  );
  const normalizedSlots = slots.map((slot) =>
    slot.presetId === "legacy-ok" ? { ...slot, presetId: undefined, enabled: false } : slot,
  );
  const rawMusicPresetId =
    typeof raw.musicPresetId === "string" ? raw.musicPresetId.trim() || undefined : undefined;
  const legacyMusicSlots = LEGACY_QUICK_MESSAGE_MUSIC_SLOTS.map((slot, index) =>
    index === 0 && rawMusicPresetId ? { ...slot, presetId: rawMusicPresetId } : slot,
  );
  const musicSlots = normalizeQuickMessageSlots(
    Array.isArray(raw.musicSlots)
      ? raw.musicSlots
      : hasSavedQuickMessages
        ? legacyMusicSlots
        : undefined,
    DEFAULT_QUICK_MESSAGE_MUSIC_SLOTS,
  );
  const normalizedSoundVolume = normalizeNumber(
    raw.soundVolume,
    defaultSettings.quickMessages.soundVolume,
    0,
    1,
  );
  const soundVolume =
    previousSettingsVersion < 35 && normalizedSoundVolume === LEGACY_DEFAULT_QUICK_MESSAGE_VOLUME
      ? LEGACY_MIGRATED_QUICK_MESSAGE_VOLUME
      : normalizedSoundVolume;

  return {
    soundEnabled: normalizeBoolean(raw.soundEnabled, defaultSettings.quickMessages.soundEnabled),
    shortcutsEnabled: normalizeBoolean(raw.shortcutsEnabled, false),
    musicShortcutsEnabled: normalizeBoolean(raw.musicShortcutsEnabled, false),
    soundVolume,
    musicPresetId: rawMusicPresetId ?? defaultSettings.quickMessages.musicPresetId,
    musicSlots,
    slots: normalizedSlots,
  };
};

export const migrateSettings = (raw: RawSettings): MigrationResult => {
  const previousVersion =
    typeof raw.settingsSchemaVersion === "number" && Number.isFinite(raw.settingsSchemaVersion)
      ? raw.settingsSchemaVersion
      : 0;
  const previousProfileVersion =
    typeof raw.profileSchemaVersion === "number" && Number.isFinite(raw.profileSchemaVersion)
      ? raw.profileSchemaVersion
      : 0;

  const merged: AppSettings = {
    settingsSchemaVersion: SETTINGS_SCHEMA_VERSION,
    profileSchemaVersion: PROFILE_SCHEMA_VERSION,
    profileId: normalizeProfileId(raw.profileId),
    nickname:
      previousProfileVersion === PROFILE_SCHEMA_VERSION ? (trimText(raw.nickname) ?? "") : "",
    roomName: trimText(raw.roomName) ?? DEFAULT_ROOM_NAME,
    avatarId: normalizeAvatarId(raw.avatarId),
    accountAvatarPresetId: normalizeAccountAvatarPresetId(raw.accountAvatarPresetId),
    avatarPath: undefined,
    hasCompletedProfileSetup: normalizeBoolean(
      raw.hasCompletedProfileSetup,
      defaultSettings.hasCompletedProfileSetup,
    ),
    minimizeToTray: normalizeBoolean(raw.minimizeToTray, defaultSettings.minimizeToTray),
    isFriendOnlineNotificationEnabled: normalizeBoolean(
      raw.isFriendOnlineNotificationEnabled,
      true,
    ),
    hasSeenTrayNotice: normalizeBoolean(raw.hasSeenTrayNotice, false),
    recordingClipBeforeMs: normalizeNumber(raw.recordingClipBeforeMs, 20_000, 0, 120_000),
    recordingClipAfterMs: normalizeNumber(raw.recordingClipAfterMs, 8_000, 0, 120_000),
    hasDismissedRecordingClipConsent: normalizeBoolean(raw.hasDismissedRecordingClipConsent, false),
    uiScale: raw.uiScale === 110 || raw.uiScale === 125 ? raw.uiScale : 100,
    isHardwareAccelerationEnabled: true,
    isOverlayEnabled: true,
    preferredInputDeviceId: trimUnknownText(raw.preferredInputDeviceId),
    audioDevicePresets: normalizeAudioDevicePresets(raw.audioDevicePresets),
    audioDevicePresetShortcut: trimUnknownText(raw.audioDevicePresetShortcut)?.slice(0, 80) ?? "",
    // Enable the feature once for users upgrading from v3.4.18 and earlier.
    // After this migration, a saved opt-out remains respected.
    isBackgroundAudioBalanceEnabled:
      previousVersion < 37 ? true : normalizeBoolean(raw.isBackgroundAudioBalanceEnabled, true),
    backgroundAudioBalanceShortcut:
      trimUnknownText(raw.backgroundAudioBalanceShortcut)?.slice(0, 80) ?? "",
    phoneMicMode:
      raw.phoneMicMode === "wifi" || raw.phoneMicMode === "usb" ? raw.phoneMicMode : "web",
    preferredOutputDeviceId: trimUnknownText(raw.preferredOutputDeviceId),
    microphoneSendVolume: normalizeNumber(
      raw.microphoneSendVolume,
      defaultSettings.microphoneSendVolume,
      0.5,
      1.5,
    ),
    speakerMasterVolume: normalizeNumber(
      raw.speakerMasterVolume,
      defaultSettings.speakerMasterVolume,
      0,
      2,
    ),
    isFriendLoudnessBalanceEnabled: normalizeBoolean(
      raw.isFriendLoudnessBalanceEnabled,
      defaultSettings.isFriendLoudnessBalanceEnabled,
    ),
    globalMuteShortcut: "",
    phoneModeShortcut: (trimUnknownText(raw.phoneModeShortcut) ?? "").slice(0, 80),
    phoneModeTrigger: raw.phoneModeTrigger === "toggle" ? "toggle" : "hold",
    pushToTalkShortcut:
      trimUnknownText(raw.pushToTalkShortcut) ?? defaultSettings.pushToTalkShortcut,
    recordingMarkerShortcut:
      trimUnknownText(raw.recordingMarkerShortcut) ?? defaultSettings.recordingMarkerShortcut,
    recordingSaveDirectory: trimUnknownText(raw.recordingSaveDirectory),
    recordingLibraryQuotaGb:
      (previousVersion < 24 && raw.recordingLibraryQuotaGb === 5) ||
      (previousVersion < 33 && raw.recordingLibraryQuotaGb === 10)
        ? 20
        : normalizeNumber(
            raw.recordingLibraryQuotaGb,
            defaultSettings.recordingLibraryQuotaGb,
            1,
            100,
          ),
    isRecordingWasteAutoCleanupEnabled: normalizeBoolean(
      raw.isRecordingWasteAutoCleanupEnabled,
      defaultSettings.isRecordingWasteAutoCleanupEnabled,
    ),
    isStorageAutoCleanupEnabled: normalizeBoolean(raw.isStorageAutoCleanupEnabled, true),
    isRecordingShortAutoCleanupEnabled: normalizeBoolean(
      raw.isRecordingShortAutoCleanupEnabled,
      true,
    ),
    // Saved and legacy configurations keep their choice or original fallback;
    // the new-profile recommendation only applies through defaultSettings.
    aiAsrModel:
      raw.aiAsrModel === "qwen3-asr-1.7b-force" ||
      raw.aiAsrModel === "qwen3-asr-0.6b-force" ||
      raw.aiAsrModel === "fun-asr-nano-2512" ||
      raw.aiAsrModel === "glm-asr-nano-2512" ||
      raw.aiAsrModel === "fireredasr2-aed" ||
      raw.aiAsrModel === "paraformer-zh" ||
      raw.aiAsrModel === "moss-transcribe-diarize-0.9b-q8_0" ||
      raw.aiAsrModel === "ark-asr-3b-q8_0"
        ? raw.aiAsrModel
        : raw.aiAsrModel === "qwen3-asr-0.6b"
          ? "qwen3-asr-0.6b-force"
          : "qwen3-asr-0.6b-force",
    aiAsrGameLexicon: normalizeAsrGameLexicon(raw.aiAsrGameLexicon),
    aiOrganizerProvider:
      previousVersion < 36 || raw.aiOrganizerProvider !== "custom" ? "cloud" : "custom",
    aiTextModelPreset:
      previousVersion < 36 || raw.aiOrganizerProvider !== "custom" ? "cloud" : "custom",
    aiTranscriptionProvider:
      previousVersion >= 36 &&
      (raw.aiTranscriptionProvider === "local" || raw.aiTranscriptionProvider === "custom")
        ? raw.aiTranscriptionProvider
        : "cloud",
    assistantStreamingModel: isAssistantStreamingModel(raw.assistantStreamingModel)
      ? raw.assistantStreamingModel
      : DEFAULT_ASSISTANT_STREAMING_MODEL,
    isAiCloudLocalAssistEnabled: normalizeBoolean(raw.isAiCloudLocalAssistEnabled, true),
    aiCloudLocalAsrModel:
      typeof raw.aiCloudLocalAsrModel === "string" &&
      Object.hasOwn(AI_ASR_MODEL_NAMES, raw.aiCloudLocalAsrModel)
        ? raw.aiCloudLocalAsrModel
        : DEFAULT_CLOUD_LOCAL_ASR_MODEL_ID,
    // Room Ask is a shared cloud capability. Legacy local/custom selections
    // must not make friends download Qwen before they can ask a question.
    aiRoomAskProvider:
      previousVersion < 36 || raw.aiOrganizerProvider !== "custom" ? "cloud" : "custom",
    aiProcessingMode:
      raw.aiProcessingMode === "immediate" || raw.aiProcessingMode === "low_resource"
        ? raw.aiProcessingMode
        : "after_game",
    isAiAutoOrganizeEnabled: normalizeBoolean(raw.isAiAutoOrganizeEnabled, true),
    isAiAutoUploadEnabled: false,
    relayServerUrl:
      normalizeRelayServerUrl(trimUnknownText(raw.relayServerUrl)) ??
      defaultSettings.relayServerUrl,
    isDeveloperModeEnabled: normalizeBoolean(raw.isDeveloperModeEnabled, false),
    memberVolumes:
      raw.memberVolumes &&
      typeof raw.memberVolumes === "object" &&
      !Array.isArray(raw.memberVolumes)
        ? Object.fromEntries(
            Object.entries(raw.memberVolumes)
              .filter(
                ([name, value]) =>
                  name.trim() && typeof value === "number" && Number.isFinite(value),
              )
              .slice(0, 50)
              .map(([name, value]) => [name.slice(0, 24), Math.max(0, Math.min(3, Number(value)))]),
          )
        : {},
    soundVolume: normalizeNumber(raw.soundVolume, defaultSettings.soundVolume, 0, 1),
    isSystemNotificationEnabled: true,
    isGameDetectionEnabled: true,
    isRiftKitAutoLaunchEnabled: raw.isRiftKitAutoLaunchEnabled === true,
    // Dynamic weather is always on; legacy opt-out values must not leave the
    // feature disabled after its user-facing switch is removed.
    isDynamicWeatherEnabled: true,
    weatherLocationMode: raw.weatherLocationMode === "manual" ? "manual" : "auto",
    weatherManualCity: trimUnknownText(raw.weatherManualCity) ?? "",
    isSystemWeatherLocationEnabled: normalizeBoolean(raw.isSystemWeatherLocationEnabled, true),
    // Visual weather has one complete presentation. Keep the legacy field for
    // settings compatibility, but never migrate users into a reduced tier.
    weatherEffectMode: "standard",
    micEqualizerGains: [0, 0, 0, 0, 0],
    lowCutFrequency: "75",
    micMonitorMode: "processed",
    isNoiseSuppressionEnabled: raw.isNoiseSuppressionEnabled !== false,
    noiseSuppressionStrength:
      raw.noiseSuppressionStrength === "low" || raw.noiseSuppressionStrength === "strong"
        ? raw.noiseSuppressionStrength
        : "auto",
    isEchoCancellationEnabled: raw.isEchoCancellationEnabled !== false,
    isAutoGainControlEnabled: raw.isAutoGainControlEnabled !== false,
    isVoiceEnhancementEnabled: raw.isVoiceEnhancementEnabled !== false,
    isPushToTalkEnabled: raw.isPushToTalkEnabled === true,
    isMutedSpeechReminderEnabled: true,
    isAutoRecordOnJoinEnabled: normalizeBoolean(raw.isAutoRecordOnJoinEnabled, false),
    isRecordingAutoGameMarkerEnabled: true,
    isUiSoundEnabled: true,
    quickMessages: normalizeQuickMessages(raw.quickMessages, previousVersion),
    isBackgroundUpdateCheckEnabled: raw.isBackgroundUpdateCheckEnabled !== false,
    lastCollectionViewedAt: trimUnknownText(raw.lastCollectionViewedAt),
    collectionViewedAtByRoom: normalizeCollectionViewedAtByRoom(raw.collectionViewedAtByRoom),
    hasInitializedCollectionReadState: raw.hasInitializedCollectionReadState === true,
    isAutoDownloadUpdateEnabled:
      typeof raw.isAutoDownloadUpdateEnabled === "boolean"
        ? raw.isAutoDownloadUpdateEnabled
        : defaultSettings.isAutoDownloadUpdateEnabled,
    isAutoInstallUpdateEnabled:
      typeof raw.isAutoInstallUpdateEnabled === "boolean"
        ? raw.isAutoInstallUpdateEnabled
        : defaultSettings.isAutoInstallUpdateEnabled,
    lastUpdateCheckAt: trimUnknownText(raw.lastUpdateCheckAt),
    lastUpdateVersionSeen: trimUnknownText(raw.lastUpdateVersionSeen),
    lastReleaseNotesVersionSeen: trimUnknownText(raw.lastReleaseNotesVersionSeen),
    lastDailyRoomReportSeen:
      raw.lastDailyRoomReportSeen && typeof raw.lastDailyRoomReportSeen === "object"
        ? Object.fromEntries(
            Object.entries(raw.lastDailyRoomReportSeen).filter(
              ([roomId, date]) =>
                isStoredRoomId(roomId) &&
                typeof date === "string" &&
                /^\d{4}-\d{2}-\d{2}$/.test(date),
            ),
          )
        : undefined,
  };

  const isProfileReady = merged.nickname.length > 0 && isBuiltInAvatarId(merged.avatarId);
  merged.hasCompletedProfileSetup =
    !raw.avatarPath &&
    previousProfileVersion === PROFILE_SCHEMA_VERSION &&
    Boolean(merged.hasCompletedProfileSetup) &&
    isProfileReady;

  return {
    settings: merged,
    migrated: previousVersion !== SETTINGS_SCHEMA_VERSION || Boolean(raw.avatarPath),
    previousVersion,
  };
};
