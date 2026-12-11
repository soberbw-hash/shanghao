export const RIFTKIT_ID = "com.shanghao.riftkit";
export const RIFTKIT_RELEASES_URL = "https://github.com/soberbw-hash/ShangHao-RiftKit/releases";

export type ToolboxToolId = typeof RIFTKIT_ID;
export type ToolboxTheme = "light" | "dark" | "system";

export interface ToolboxUpdateStatus {
  phase:
    "idle" | "checking" | "available" | "downloading" | "staged" | "failed" | "pending_signature";
  latestVersion?: string;
  message?: string;
}

export interface ToolboxToolStatus {
  availability: "unsupported" | "not-installed" | "installed" | "connected";
  installedVersion?: string;
  installerVersion: string;
  canUninstall?: boolean;
  installation?: { phase: "download" | "setup"; percent: number };
  update?: ToolboxUpdateStatus;
}

export interface ToolboxApi {
  status: (id: ToolboxToolId) => Promise<ToolboxToolStatus>;
  install: (id: ToolboxToolId) => Promise<ToolboxToolStatus>;
  open: (id: ToolboxToolId, theme: ToolboxTheme) => Promise<ToolboxToolStatus>;
  update: (id: ToolboxToolId) => Promise<ToolboxToolStatus>;
  uninstall: (id: ToolboxToolId) => Promise<ToolboxToolStatus>;
}
