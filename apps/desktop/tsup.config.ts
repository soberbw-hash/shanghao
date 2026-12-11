import { defineConfig } from "tsup";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  entry: {
    "main/index": path.join(currentDirectory, "src/main/entry.ts"),
    "main/app": path.join(currentDirectory, "src/main/index.ts"),
    "main/assistant-streaming-worker": path.join(
      currentDirectory,
      "src/main/assistant-streaming-worker.ts",
    ),
    "main/screen-capture-probe": path.join(currentDirectory, "src/main/screen-capture-probe.ts"),
    "main/screen-source-process": path.join(currentDirectory, "src/main/screen-source-process.ts"),
    "preload/index": path.join(currentDirectory, "src/preload/index.ts"),
    "preload/overlay": path.join(currentDirectory, "src/preload/overlay.ts"),
    "preload/screen-share-viewer": path.join(
      currentDirectory,
      "src/preload/screen-share-viewer.ts",
    ),
    "tests/visual/capture-ui": path.join(currentDirectory, "tests/visual/capture-ui.ts"),
    "tests/electron-recording-playback-smoke": path.join(
      currentDirectory,
      "tests/electron-recording-playback-smoke.ts",
    ),
    "tests/electron-asr-runtime-smoke": path.join(
      currentDirectory,
      "tests/electron-asr-runtime-smoke.ts",
    ),
    "tests/electron-phone-input-smoke": path.join(
      currentDirectory,
      "tests/electron-phone-input-smoke.ts",
    ),
  },
  // A watched rebuild must not remove preloads while the running app opens a window.
  // Standalone builds still clean obsolete output before producing a fresh bundle.
  clean: !process.argv.includes("--watch"),
  dts: false,
  format: ["cjs"],
  outDir: "dist-electron",
  outExtension() {
    return {
      js: ".cjs",
    };
  },
  platform: "node",
  // Keep source maps for the watched developer process, but do not ship them
  // inside production installers. Runtime logs already preserve useful stacks.
  sourcemap: process.argv.includes("--watch"),
  splitting: false,
  define: {
    "process.env.SHANGHAO_RIFTKIT_UPDATE_PUBLIC_KEY": JSON.stringify(
      process.env.SHANGHAO_RIFTKIT_UPDATE_PUBLIC_KEY ?? "",
    ),
  },
  external: [
    /^electron($|\/)/,
    "ffmpeg-static",
    "ffprobe-static",
    "uiohook-napi",
    "sherpa-onnx-node",
  ],
  noExternal: [/^@private-voice\//, "ws"],
});
