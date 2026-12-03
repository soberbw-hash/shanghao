import { createRoot } from "react-dom/client";
import { StrictMode } from "react";
import { AI_PROMPT_GUIDANCE, AI_PROMPT_PROFILE_IDS } from "@private-voice/shared";
import { describeAiPromptRules } from "@private-voice/shared/constants/ai-prompt-template-rules";
import type {
  AccountSnapshot,
  CloudAiAdminMutation,
  CloudAiAdminSnapshot,
} from "@private-voice/shared";
import { CloudAiAdminPanel } from "../../src/renderer/src/components/settings/CloudAiAdminPanel";
import { useAccountStore } from "../../src/renderer/src/store/accountStore";
import "../../src/renderer/src/styles/index.css";

const snapshot: CloudAiAdminSnapshot = {
  revision: 0,
  providers: [],
  prompts: AI_PROMPT_PROFILE_IDS.map((id) => ({
    id,
    guidance: AI_PROMPT_GUIDANCE[id],
    defaultGuidance: AI_PROMPT_GUIDANCE[id],
    fixedRules: describeAiPromptRules(id),
  })),
  assistantPolicy: { questionMaxChars: 500, answerMaxTokens: 512, requestsPerMinute: 4 },
  deviceOperations: {
    dictation: { provider: "cloud", shortPauseMs: 800, longPauseMs: 1150, maximumCaptureMs: 25000 },
    recordings: {
      cleanupEnabled: true,
      shortCleanupEnabled: true,
      quotaGb: 20,
      silencePeakDb: -60,
      shortRecordingMs: 300000,
      activeFileGraceMs: 120000,
      filesPerCycle: 8,
      firstRunDelayMs: 60000,
      intervalMs: 900000,
      recycleRetentionMs: 604800000,
    },
    temporaryFiles: { staleAfterMs: 604800000, maximumRemovals: 100 },
    background: {
      gameDetectionEnabled: true,
      activityFallbackMs: 25000,
      weatherEnabled: false,
      autoRecordEnabled: true,
      autoGameMarkerEnabled: true,
      publishRecapEnabled: false,
      updateCheckEnabled: true,
    },
  },
};
let calls = 0;
Object.defineProperty(window, "desktopApi", {
  configurable: true,
  value: {
    cloudAiAdmin: {
      importKey: async () => {
        document.documentElement.dataset.imported = "true";
        return true;
      },
      get: async () => structuredClone(snapshot),
      change: async (mutation: CloudAiAdminMutation) => {
        document.documentElement.dataset.mutations = String(++calls);
        await new Promise((resolve) => setTimeout(resolve, 80));
        if (mutation.revision !== snapshot.revision) throw Error("cloud_ai_admin_conflict");
        if (mutation.action === "set-prompt") {
          snapshot.prompts = snapshot.prompts?.map((p) =>
            p.id === mutation.profileId
              ? { ...p, guidance: mutation.guidance ?? p.defaultGuidance }
              : p,
          );
        } else if (mutation.action === "save") {
          const provider = {
            ...mutation.provider,
            id: mutation.provider.id ?? "synthetic-service",
            hasKey: true,
            active: false,
            fallback: snapshot.providers.find((p) => p.id === mutation.provider.id)?.fallback,
          };
          Reflect.deleteProperty(provider, "apiKey");
          snapshot.providers = [
            ...snapshot.providers.filter((p) => p.id !== provider.id),
            provider,
          ];
        } else if (mutation.action === "delete")
          snapshot.providers = snapshot.providers.filter((p) => p.id !== mutation.id);
        else if (mutation.action === "set-fallback" || mutation.action === "clear-fallback")
          snapshot.providers = snapshot.providers.map((p) => ({
            ...p,
            fallback: mutation.action === "set-fallback" && p.id === mutation.id,
          }));
        else
          snapshot.providers = snapshot.providers.map((p) =>
            p.id === mutation.id ? { ...p, active: mutation.action === "activate" } : p,
          );
        snapshot.revision++;
        return structuredClone(snapshot);
      },
    },
  },
});
useAccountStore.setState({
  snapshot: { status: "signed_in", profile: { userId: "synthetic-admin" } } as AccountSnapshot,
});
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CloudAiAdminPanel />
  </StrictMode>,
);
