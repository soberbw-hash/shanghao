import { app, dialog } from "electron";
import path from "node:path";
import { createAssetStudioStorage } from "./asset-studio-storage";

export const bundledAssetStudioDirectory = () =>
  path.join(
    app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), "resources"),
    "asset-studio",
  );

export const mainAssetStudioStorage = () =>
  createAssetStudioStorage(
    path.join(
      !app.isPackaged && process.env.SHANGHAO_CAPTURE_PATH
        ? path.dirname(process.env.SHANGHAO_CAPTURE_PATH)
        : path.join(app.getPath("appData"), "ShangHaoAssetStudio"),
      "managed-package",
    ),
    bundledAssetStudioDirectory(),
    Date.now,
    app.isPackaged
      ? path.join(process.resourcesPath, "app.asar", "dist", "assets")
      : path.join(app.getAppPath(), "dist", "assets"),
  );

export async function openManagedStudioContent() {
  const studio = mainAssetStudioStorage();
  if (!(await studio.status()).installed) {
    const choice = await dialog.showMessageBox({
      message: "需要先安装上号素材",
      buttons: ["安装", "取消"],
      cancelId: 1,
    });
    if (choice.response !== 0) return;
    await studio.install();
  }
  return studio.open();
}
