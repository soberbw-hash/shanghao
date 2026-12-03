import { createRoot } from "react-dom/client";
import {
  DEFAULT_QUICK_MESSAGE_SLOTS,
  DEFAULT_QUICK_MESSAGE_MUSIC_SLOTS,
} from "@private-voice/shared";
import type {
  AppSettings,
  AiModelStatus,
  DesktopApi,
  RecordingLibraryItem,
  RendererDiagnosticsSummary,
  RuntimeInfo,
} from "@private-voice/shared";

import { SETTINGS_SECTION_REQUEST_KEY } from "../../src/renderer/src/features/settings/settingsSectionState";
import "../../src/renderer/src/styles/index.css";

const actions = document.documentElement.dataset;
const settings = {
  avatarId: "fox",
  minimizeToTray: false,
  interfaceSoundVolume: 0,
  weatherManualCity: "",
  weatherLocationMode: "auto",
  preferredInputDeviceId: "",
  preferredOutputDeviceId: "",
  memberVolumes: {},
  recordingLibraryQuotaGb: 20,
  recordingMarkerShortcut: "F8",
  aiOrganizerProvider: "cloud",
  aiTranscriptionProvider: "cloud",
  quickMessages: {
    slots: DEFAULT_QUICK_MESSAGE_SLOTS,
    musicSlots: DEFAULT_QUICK_MESSAGE_MUSIC_SLOTS,
    soundEnabled: true,
    soundVolume: 50,
  },
} as AppSettings;
let removed = false;
let automatic = true;
let installed = false;
let models = [
  {
    id: "qwen3-asr-0.6b-force",
    name: "均衡识别",
    phase: "installed",
    activeRevision: "fixture",
    approximateBytes: 1024 ** 3,
  },
  {
    id: "qwen3-forced-aligner-0.6b",
    name: "时间对齐",
    phase: "installed",
    activeRevision: "fixture",
    approximateBytes: 1024 ** 3,
  },
] as AiModelStatus[];
let recordings = ["周六开黑", "周日聊天"].map((title, index): RecordingLibraryItem => ({
  id: `fixture-${index}`,
  recordingId: `fixture-${index}`,
  title,
  filePath: `fixture-${index}.m4a`,
  fileName: `fixture-${index}.m4a`,
  mediaUrl: `data:audio/mp4,fixture-${index}`,
  createdAt: "2026-11-28T09:30:00Z",
  modifiedAt: "2026-11-28T10:30:00Z",
  fileSize: 6 * 1024 ** 2,
  isFavorite: index === 1,
  markers: [],
}));
const aiSnapshot = () => ({
  models,
  modelConfigurationBusy: actions.modelBusy === "true",
  scheduler: { gameActive: false },
});
window.desktopApi = {
  app: {
    writeLog: async () => undefined,
    openExternal: async (url: string) => {
      actions.externalUrl = url;
    },
  },
  ai: {
    getSnapshot: async () => aiSnapshot(),
    controlModel: async (id: string, action: string) => {
      actions.modelRemoved = `${id}:${action}`;
      models = models.filter((entry) => entry.id !== id);
      return aiSnapshot();
    },
    getCustomProvider: async () => ({ configured: false, hasApiKey: false }),
    getTranscriptionProvider: async () => ({ cloudConfigured: true, customConfigured: false }),
    onStatus: () => () => undefined,
    onVoiceMemoryStatus: () => () => undefined,
    listVoiceMemories: async () => [],
  },
  windows: {
    getStatus: async () => ({ firewall: {}, iconOverlays: {} }),
  },
  weather: { getSnapshot: async () => ({ source: "fallback" }) },
  recording: {
    list: async () => ({
      items: recordings,
      totalBytes: recordings.reduce((total, item) => total + item.fileSize, 0),
      directory: "",
    }),
    deleteMany: async (paths: string[]) => {
      actions.recordingsRecycled = paths.join(",");
      recordings = recordings.filter((item) => !paths.includes(item.filePath));
      return { deletedFilePaths: paths, failed: [] };
    },
  },
  recordingRecycle: { list: async () => [] },
  diagnostics: {
    exportBundle: async (summary?: RendererDiagnosticsSummary) => {
      actions.exported = summary?.roomLifecycleState;
      return {};
    },
  },
  settings: {
    reset: async () => {
      actions.reset = "true";
      return settings;
    },
  },
  storage: {
    inspect: async (mode: "idle" | "manual") => {
      actions.inspected = mode;
      const temporary = { bytes: removed ? 0 : 4 * 1024 ** 2, files: removed ? 0 : 2 };
      return {
        usage: [
          {
            category: "models",
            bytes: models.length * 1024 ** 3,
            files: models.length,
            complete: true,
          },
          {
            category: "recordings",
            bytes: recordings.length * 6 * 1024 ** 2,
            files: recordings.length,
            complete: true,
          },
          { category: "temporary", ...temporary, complete: true },
          ...(installed
            ? [{ category: "assetStudio", bytes: 1024 ** 2, files: 4, complete: true }]
            : []),
        ],
        candidates:
          mode === "idle"
            ? []
            : [
                ...(!removed ? [{ id: "temporary", ...temporary }] : []),
                ...(installed ? [{ id: "assetStudio", bytes: 1024 ** 2, files: 4 }] : []),
              ],
        autoCleanupEnabled: automatic,
        assetStudioInstalled: installed,
        unavailable: [],
      };
    },
    clean: async (items: string[], mode: "idle" | "manual") => {
      actions.cleaned = items.join(",");
      actions.cleanupMode = mode;
      removed = true;
      return { removedItems: 2, removedBytes: 4 * 1024 ** 2, recycledRecordings: 0, skipped: [] };
    },
    setAutomaticCleanup: async (enabled: boolean) => {
      automatic = enabled;
      actions.automatic = String(enabled);
      return enabled;
    },
    assetStudioStatus: async () => ({ installed, canInstall: true }),
    installAssetStudio: async () => {
      installed = true;
      actions.installed = "true";
    },
  },
} as unknown as DesktopApi;
window.confirm = () => {
  actions.confirmed = "true";
  return actions.allowReset === "true";
};
sessionStorage.setItem(SETTINGS_SECTION_REQUEST_KEY, "diagnostics");
const { useSettingsStore } = await import("../../src/renderer/src/store/settingsStore");
const { SettingsPage } = await import("../../src/renderer/src/pages/SettingsPage");
const { useAccountStore } = await import("../../src/renderer/src/store/accountStore");
useAccountStore.setState({ snapshot: { status: "guest", configured: true, guestAllowed: true } });
useSettingsStore.setState({
  settings,
  runtimeInfo: { version: "3.4.23" } as RuntimeInfo,
  updateStatus: { ...useSettingsStore.getState().updateStatus, message: "当前已经是最新版本" },
});
createRoot(document.getElementById("root")!).render(<SettingsPage />);
