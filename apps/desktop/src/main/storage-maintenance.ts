import { app } from "electron";
import path from "node:path";
import {
  type StorageCleanupId,
  type StorageCleanupMode,
  type StorageCleanupResult,
  type StorageInspection,
  type StorageUsage,
} from "@private-voice/shared";
import {
  STORAGE_AUTOMATIC_IDLE_DAYS,
  STORAGE_DAY_MS,
  STORAGE_MANUAL_IDLE_DAYS,
} from "@private-voice/shared/constants/storage-maintenance";
import type { PersistentAiStoragePaths } from "./ai-storage";
import type { SettingsStore } from "./settings-store";
import { resolveRecordingDirectory } from "./recording-path";
import { asrTemporaryDirectory, pruneStaleAsrTempFiles } from "./asr-temp-files";
import { mainAssetStudioStorage } from "./asset-studio-paths";
import { inspectStorageDirectory } from "./storage-usage";

const idleAge = STORAGE_MANUAL_IDLE_DAYS * STORAGE_DAY_MS;

export function createStorageMaintenance(
  settings: SettingsStore,
  ai: PersistentAiStoragePaths,
  recordings: (cutoff: number, preview: boolean) => Promise<{ count: number; bytes: number }>,
) {
  const studio = mainAssetStudioStorage();
  const autoEnabled = () => settings.getSnapshot().isStorageAutoCleanupEnabled === true;
  const inspecting = new Map<StorageCleanupMode, Promise<StorageInspection>>();
  let cleaning: Promise<StorageCleanupResult> | undefined;

  const inspect = async (mode: StorageCleanupMode): Promise<StorageInspection> => {
    const now = Date.now();
    const age = mode === "idle" ? idleAge : 0;
    const cutoff = now - age;
    const entries: Array<[StorageUsage["category"], string]> = [
      ["models", ai.models],
      ["runtimes", ai.runtimes],
      [
        "recordings",
        resolveRecordingDirectory(
          settings.getSnapshot().recordingSaveDirectory,
          app.getPath("documents"),
        ),
      ],
      [
        "updates",
        path.join(
          process.env.LOCALAPPDATA || path.resolve(app.getPath("appData"), "..", "Local"),
          "shanghao-updater",
        ),
      ],
      ["temporary", asrTemporaryDirectory()],
    ];
    const [usage, optional, temporary, waste] = await Promise.all([
      Promise.all(entries.map(([id, folder]) => inspectStorageDirectory(id, folder))),
      studio.inspect(cutoff).catch(() => null),
      pruneStaleAsrTempFiles(undefined, now, undefined, {
        staleAfterMs: age,
        preview: true,
      }).catch(() => null),
      mode === "idle" ? recordings(cutoff, true).catch(() => null) : undefined,
    ]);
    const result: StorageInspection = {
      usage,
      candidates: [],
      assetStudioInstalled: Boolean(optional),
      autoCleanupEnabled: autoEnabled(),
      unavailable: [],
    };
    if (optional) {
      result.usage.push(optional.usage);
      if (optional.eligible)
        result.candidates.push({
          id: "assetStudio",
          files: optional.usage.files,
          bytes: optional.usage.bytes,
          lastUsedAt: optional.lastUsedAt,
        });
    } else if (optional === null) result.unavailable.push("assetStudio");
    if (temporary?.removed)
      result.candidates.push({
        id: "temporary",
        files: temporary.removed,
        bytes: temporary.removedBytes,
      });
    if (temporary === null) result.unavailable.push("temporary");
    if (waste?.count)
      result.candidates.push({ id: "recordings", files: waste.count, bytes: waste.bytes });
    if (waste === null) result.unavailable.push("recordings");
    return result;
  };
  const clean = (items: StorageCleanupId[], mode: StorageCleanupMode | "automatic") => {
    if (cleaning) throw Error("storage_cleanup_busy");
    const now = Date.now();
    const automatic = mode === "automatic";
    const age = automatic
      ? STORAGE_AUTOMATIC_IDLE_DAYS * STORAGE_DAY_MS
      : mode === "idle"
        ? idleAge
        : 0;
    const allowed = () => !automatic || autoEnabled();
    cleaning = (async () => {
      const result: StorageCleanupResult = {
        removedBytes: 0,
        removedItems: 0,
        recycledRecordings: 0,
        skipped: [],
      };
      for (const id of items) {
        if (!allowed()) break;
        try {
          if (id === "assetStudio") {
            const removed = await studio.clean(now - age, allowed);
            if (!removed) continue;
            result.removedBytes += removed.bytes;
            result.removedItems++;
          } else if (id === "temporary") {
            const removed = await pruneStaleAsrTempFiles(undefined, now, undefined, {
              staleAfterMs: age,
              allowed,
            });
            result.removedBytes += removed.removedBytes;
            result.removedItems += removed.removed;
          } else {
            result.recycledRecordings += (await recordings(now - age, false)).count;
          }
        } catch {
          result.skipped.push(id);
        }
      }
      return result;
    })().finally(() => {
      cleaning = undefined;
    });
    return cleaning;
  };

  const runAutomatic = () => {
    if (autoEnabled() && !cleaning) {
      // Recording retention shares the recording library's own maintenance loop.
      void clean(["assetStudio", "temporary"], "automatic").catch(() => undefined);
    }
  };
  const firstRun = setTimeout(runAutomatic, 180_000);
  const interval = setInterval(runAutomatic, STORAGE_DAY_MS);
  firstRun.unref();
  interval.unref();
  app.once("will-quit", () => {
    clearTimeout(firstRun);
    clearInterval(interval);
  });
  return {
    inspect(mode: StorageCleanupMode) {
      const pending = inspecting.get(mode);
      if (pending) return pending;
      const next = inspect(mode).finally(() => inspecting.delete(mode));
      inspecting.set(mode, next);
      return next;
    },
    clean,
    async setAutomaticCleanup(enabled: boolean) {
      const next = await settings.save({ isStorageAutoCleanupEnabled: enabled });
      const saved = next.isStorageAutoCleanupEnabled === true;
      if (saved) runAutomatic();
      return saved;
    },
    studio,
  };
}
