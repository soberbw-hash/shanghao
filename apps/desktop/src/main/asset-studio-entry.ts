import path from "node:path";
import { app, dialog } from "electron";
import { bundledAssetStudioDirectory, openManagedStudioContent } from "./asset-studio-paths";
export function launchBundledAssetStudio(load: NodeJS.Require): void {
  // Select the independent profile before loading any voice, account or storage service.
  const root = bundledAssetStudioDirectory();
  try {
    load(path.join(root, "desktop.cjs")).startStudio({
      root,
      openContent: openManagedStudioContent,
    });
  } catch (error) {
    void app.whenReady().then(() => {
      dialog.showErrorBox(
        "上号素材无法打开",
        error instanceof Error ? error.message : String(error),
      );
      app.exit(1);
    });
  }
}
