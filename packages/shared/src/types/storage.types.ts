export interface StorageUsage {
  category: "models" | "runtimes" | "recordings" | "updates" | "temporary" | "assetStudio";
  bytes: number;
  files: number;
  complete: boolean;
}
export type StorageCleanupId = "assetStudio" | "temporary" | "recordings";
export type StorageCleanupMode = "idle" | "manual";

export interface StorageCleanupCandidate {
  id: StorageCleanupId;
  files: number;
  bytes: number;
  lastUsedAt?: number;
}

export interface StorageInspection {
  usage: StorageUsage[];
  candidates: StorageCleanupCandidate[];
  autoCleanupEnabled: boolean;
  assetStudioInstalled: boolean;
  unavailable: StorageCleanupId[];
}

export interface StorageCleanupResult {
  removedBytes: number;
  removedItems: number;
  recycledRecordings: number;
  skipped: StorageCleanupId[];
}

export interface StorageApi {
  inspect: (mode?: StorageCleanupMode) => Promise<StorageInspection>;
  clean: (items: StorageCleanupId[], mode?: StorageCleanupMode) => Promise<StorageCleanupResult>;
  setAutomaticCleanup: (enabled: boolean) => Promise<boolean>;
  assetStudioStatus: () => Promise<{ installed: boolean; canInstall: boolean }>;
  installAssetStudio: () => Promise<void>;
}
