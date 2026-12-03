import path from "node:path";
import { createRequire } from "node:module";
import { app } from "electron";
import { platformService } from "./platform/PlatformService";
import { launchBundledAssetStudio } from "./asset-studio-entry";

const load = createRequire(__filename);
const screenSourceQuery = process.argv.find((arg) =>
  arg.startsWith("--shanghao-screen-source-query="),
);
if (screenSourceQuery) {
  const encodedQuery = screenSourceQuery.slice(screenSourceQuery.indexOf("=") + 1);
  void load(path.join(__dirname, "screen-source-process.cjs")).runScreenSourceQuery(encodedQuery);
} else if (process.argv.includes("--asset-studio")) {
  launchBundledAssetStudio(load);
} else if (
  app.isPackaged &&
  platformService.isWindows &&
  process.env.SHANGHAO_SCREEN_CAPTURE_PROBE_DIR &&
  process.argv.includes("--verify-screen-capture")
) {
  load(path.join(__dirname, "screen-capture-probe.cjs"));
} else {
  load(path.join(__dirname, "app.cjs"));
}
