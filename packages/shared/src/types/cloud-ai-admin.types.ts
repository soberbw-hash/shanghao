import type { AiPromptProfileId } from "../constants/ai-prompt-profiles";

export interface CloudAiAdminProvider {
  id: string;
  kind: "text" | "speech";
  name: string;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  active: boolean;
  /** An inactive provider explicitly selected for failover within its own kind. */
  fallback?: boolean;
}
export interface CloudAiAdminSnapshot {
  revision: number;
  providers: CloudAiAdminProvider[];
  prompts?: {
    id: AiPromptProfileId;
    guidance: string;
    defaultGuidance: string;
    fixedRules: string;
  }[];
  assistantPolicy?: {
    questionMaxChars: number;
    answerMaxTokens: number;
    requestsPerMinute: number;
  };
  deviceOperations?: {
    dictation: {
      provider: "cloud" | "local" | "custom";
      shortPauseMs: number;
      longPauseMs: number;
      maximumCaptureMs: number;
    };
    recordings: {
      cleanupEnabled: boolean;
      shortCleanupEnabled: boolean;
      quotaGb: number;
      silencePeakDb: number;
      shortRecordingMs: number;
      activeFileGraceMs: number;
      filesPerCycle: number;
      firstRunDelayMs: number;
      intervalMs: number;
      recycleRetentionMs: number;
    };
    temporaryFiles: { staleAfterMs: number; maximumRemovals: number };
    storageCleanup?: { enabled: boolean; manualDays: number; automaticDays: number };
    background: {
      gameDetectionEnabled: boolean;
      activityFallbackMs: number;
      weatherEnabled: boolean;
      autoRecordEnabled: boolean;
      autoGameMarkerEnabled: boolean;
      publishRecapEnabled: boolean;
      updateCheckEnabled: boolean;
    };
  };
}
export type CloudAiAdminMutation = {
  revision: number;
} & (
  | {
      action: "save";
      provider: Omit<CloudAiAdminProvider, "id" | "hasKey" | "active" | "fallback"> & {
        id?: string;
        apiKey?: string;
      };
    }
  | { action: "activate" | "delete" | "disable" | "set-fallback" | "clear-fallback"; id: string }
  | { action: "set-prompt"; profileId: AiPromptProfileId; guidance: string | null }
);
