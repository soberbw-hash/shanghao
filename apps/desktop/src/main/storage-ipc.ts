import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import {
  IPC_CHANNELS,
  type StorageCleanupId,
  type StorageCleanupMode,
} from "@private-voice/shared";
import type { PersistentAiStoragePaths } from "./ai-storage";
import type { SettingsStore } from "./settings-store";
import { createStorageMaintenance } from "./storage-maintenance";

const cleanupIds: readonly StorageCleanupId[] = ["assetStudio", "temporary", "recordings"];

function cleanupMode(value: unknown): StorageCleanupMode {
  if (value === undefined || value === "idle") return "idle";
  if (value === "manual") return "manual";
  throw Error("invalid_storage_cleanup_mode");
}

export function registerStorageIpc(
  settings: SettingsStore,
  ai: PersistentAiStoragePaths,
  getWindow: () => BrowserWindow | null,
  recordings: (cutoff: number, preview: boolean) => Promise<{ count: number; bytes: number }>,
) {
  const maintenance = createStorageMaintenance(settings, ai, recordings);
  const channel = IPC_CHANNELS.storage;
  const bind = (name: string, handler: (value?: unknown, mode?: unknown) => unknown) =>
    ipcMain.handle(name, (event: IpcMainInvokeEvent, value: unknown, mode: unknown) => {
      const contents = getWindow()?.webContents;
      if (
        !contents ||
        contents.isDestroyed() ||
        event.sender !== contents ||
        event.senderFrame !== contents.mainFrame
      )
        throw Error("storage_forbidden");
      return handler(value, mode);
    });
  bind(channel.inspect, (mode) => maintenance.inspect(cleanupMode(mode)));
  bind(channel.clean, (items, choice) => {
    const mode = cleanupMode(choice);
    if (
      !Array.isArray(items) ||
      items.length > cleanupIds.length ||
      !items.every((id) => cleanupIds.includes(id) && (id !== "recordings" || mode === "idle"))
    )
      throw Error("invalid_storage_cleanup");
    return maintenance.clean([...new Set<StorageCleanupId>(items)], mode);
  });
  bind(channel.setAutomaticCleanup, (enabled) => {
    if (typeof enabled !== "boolean") throw Error("invalid_storage_cleanup_setting");
    return maintenance.setAutomaticCleanup(enabled);
  });
  bind(channel.assetStudioStatus, maintenance.studio.status);
  bind(channel.installAssetStudio, maintenance.studio.install);
}
