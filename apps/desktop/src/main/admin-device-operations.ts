import type { AppSettings, CloudAiAdminSnapshot } from "@private-voice/shared";
import { ASSISTANT_DICTATION } from "@private-voice/shared/constants/assistant-dictation";
import {
  STORAGE_AUTOMATIC_IDLE_DAYS,
  STORAGE_MANUAL_IDLE_DAYS,
} from "@private-voice/shared/constants/storage-maintenance";
import { ASR_TEMP_MAX_REMOVALS_PER_RUN, ASR_TEMP_STALE_AFTER_MS } from "./asr-temp-files";
import { ACTIVITY_FALLBACK_POLL_INTERVAL_MS } from "./game-detection";
import { SILENT_RECORDING_PEAK_DB } from "./recording-cleanup";
import { RECORDING_RECYCLE_RETENTION_MS } from "./recording-recycle-bin";
import { RECORDING_MAINTENANCE } from "./recording-recycle-maintenance";

export function describeAdminDeviceOperations(
  settings: AppSettings,
): NonNullable<CloudAiAdminSnapshot["deviceOperations"]> {
  return {
    dictation: {
      provider: settings.aiTranscriptionProvider ?? "cloud",
      shortPauseMs: ASSISTANT_DICTATION.shortPauseMs,
      longPauseMs: ASSISTANT_DICTATION.longPauseMs,
      maximumCaptureMs: ASSISTANT_DICTATION.maximumCaptureMs,
    },
    recordings: {
      ...RECORDING_MAINTENANCE,
      cleanupEnabled: settings.isRecordingWasteAutoCleanupEnabled,
      shortCleanupEnabled:
        settings.isRecordingWasteAutoCleanupEnabled &&
        settings.isRecordingShortAutoCleanupEnabled !== false,
      quotaGb: settings.recordingLibraryQuotaGb,
      silencePeakDb: SILENT_RECORDING_PEAK_DB,
      recycleRetentionMs: RECORDING_RECYCLE_RETENTION_MS,
    },
    temporaryFiles: {
      staleAfterMs: ASR_TEMP_STALE_AFTER_MS,
      maximumRemovals: ASR_TEMP_MAX_REMOVALS_PER_RUN,
    },
    storageCleanup: {
      enabled: settings.isStorageAutoCleanupEnabled === true,
      manualDays: STORAGE_MANUAL_IDLE_DAYS,
      automaticDays: STORAGE_AUTOMATIC_IDLE_DAYS,
    },
    background: {
      gameDetectionEnabled: settings.isGameDetectionEnabled,
      activityFallbackMs: ACTIVITY_FALLBACK_POLL_INTERVAL_MS,
      weatherEnabled: settings.isDynamicWeatherEnabled,
      autoRecordEnabled: settings.isAutoRecordOnJoinEnabled,
      autoGameMarkerEnabled: settings.isRecordingAutoGameMarkerEnabled !== false,
      publishRecapEnabled: settings.isAiAutoUploadEnabled === true,
      updateCheckEnabled: settings.isBackgroundUpdateCheckEnabled,
    },
  };
}
