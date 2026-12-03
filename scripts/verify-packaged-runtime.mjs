import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

import { extractFile, listPackage } from "@electron/asar";

const releaseDirectory = path.resolve(import.meta.dirname, "..", "apps", "desktop", "release");
const unpackedDirectory = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(releaseDirectory, "win-unpacked");
const resourcesDirectory = path.join(unpackedDirectory, "resources");
const archivePath = path.join(resourcesDirectory, "app.asar");
await access(archivePath);

// The review tool uses this EXE and shares immutable renderer assets with app.asar.
const studioDirectory = path.join(resourcesDirectory, "asset-studio");
const studioManifest = JSON.parse(
  await readFile(path.join(studioDirectory, "manifest.json"), "utf8"),
);
const desktopPackage = JSON.parse(extractFile(archivePath, "package.json").toString());
if (!studioManifest.packaged || studioManifest.version !== desktopPackage.version)
  throw new Error("Bundled asset studio version is invalid");
const sourceCatalog = JSON.parse(
  await readFile(
    path.resolve(
      import.meta.dirname,
      "../apps/desktop/src/renderer/src/assets/games/monitor-artwork/catalog.json",
    ),
    "utf8",
  ),
);
assert.deepEqual(studioManifest.games, sourceCatalog, "Bundled asset studio game catalog differs");
for (const name of [
  "desktop.cjs",
  "preload.cjs",
  "index.html",
  "app.js",
  "assets/product.css",
  "assets/review.css",
  "studio.ico",
  "assets/branding/studio-icon.png",
])
  await access(path.join(studioDirectory, name));
await assertStudioAssets();
async function assertStudioAssets() {
  for (const asset of studioManifest.assets) {
    if (
      !asset.sourcePath ||
      !/^(apps\/desktop\/|docs\/branding\/|tools\/asset-review\/assets\/)/.test(asset.sourcePath)
    )
      throw new Error("Bundled asset source is invalid");
    const source = await readFile(path.resolve(import.meta.dirname, "..", asset.sourcePath));
    const shared = asset.bundledFile;
    if (shared && !/^[a-zA-Z0-9_.-]+\.(png|jpe?g|webp|svg|ico)$/i.test(shared))
      throw new Error("Bundled shared asset filename is invalid");
    const packaged = shared
      ? extractFile(archivePath, path.join("dist", "assets", shared))
      : await readFile(path.join(studioDirectory, "assets", asset.relative));
    if (!source.equals(packaged))
      throw new Error(`Bundled studio asset changed: ${asset.relative}`);
  }
  const entry = extractFile(
    archivePath,
    path.join("dist-electron", "main", "index.cjs"),
  ).toString();
  if (!entry.includes("--asset-studio") || !entry.includes("app.cjs"))
    throw new Error("Packaged application does not expose the independent studio entry");
  const files = await readdir(studioDirectory);
  if (files.some((file) => /^runtime/.test(file)))
    throw new Error("Studio duplicates the Electron runtime");
}

// Verify the installed original and the actual EXE resources independently.
const brandDirectory = path.join(resourcesDirectory, "build");
const brandSource = JSON.parse(
  await readFile(path.join(brandDirectory, "brand-source.json"), "utf8"),
);
const brandMaster = await readFile(path.join(brandDirectory, "icon-master.png"));
const approvedMaster = await readFile(
  path.resolve(import.meta.dirname, "../docs/branding/github-avatar.png"),
);
if (
  !brandMaster.equals(approvedMaster) ||
  createHash("sha256").update(brandMaster).digest("hex") !== brandSource.sha256
) {
  throw new Error("Packaged official icon original does not match the approved source");
}
const icon = await readFile(path.join(brandDirectory, "shanghao-icon-v4.ico"));
const shortcutIcon = await readFile(path.join(brandDirectory, "shanghao-shortcut-v4.ico"));
if (!shortcutIcon.equals(icon)) throw new Error("Packaged shortcut icon differs from the app icon");

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
if (icon.readUInt16LE(4) !== sizes.length)
  throw new Error("Official Windows icon must contain nine DPI sizes");
const frames = sizes.map((pixels, index) => {
  const entry = 6 + index * 16;
  const length = icon.readUInt32LE(entry + 8);
  const offset = icon.readUInt32LE(entry + 12);
  if (
    (icon[entry] || 256) !== pixels ||
    (icon[entry + 1] || 256) !== pixels ||
    length === 0 ||
    offset + length > icon.length
  ) {
    throw new Error(`Invalid official ${pixels}px icon frame`);
  }
  return icon.subarray(offset, offset + length);
});
const executables = [path.join(unpackedDirectory, "ShangHao.exe")];
if (process.argv[3]) {
  executables.push(path.resolve(process.argv[3]));
} else if (!process.argv[2]) {
  executables.push(path.join(releaseDirectory, `ShangHao-${desktopPackage.version}-Setup-x64.exe`));
}
for (const file of executables) {
  const executable = await readFile(file);
  for (const [index, frame] of frames.entries()) {
    if (!executable.includes(frame))
      throw new Error(`${path.basename(file)} is missing the official ${sizes[index]}px icon`);
  }
}

const listFilesRecursively = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) => {
        const entryPath = path.join(directory, entry.name);
        return entry.isDirectory() ? listFilesRecursively(entryPath) : [entryPath];
      }),
    )
  ).flat();
};

const runtimeManifestPath = path.join(resourcesDirectory, "ai", "runtime-manifest.json");
const runtimeManifest = JSON.parse(await readFile(runtimeManifestPath, "utf8"));
for (const runner of [runtimeManifest.qwen.runner, runtimeManifest.asr?.runner]) {
  if (!runner) throw new Error("Packaged AI runtime manifest is missing a runner");
  const runnerPath = path.join(resourcesDirectory, "ai", runner.path);
  const runnerHash = createHash("sha256")
    .update(await readFile(runnerPath))
    .digest("hex");
  if (runnerHash !== runner.sha256) {
    throw new Error(`Packaged AI runtime hash mismatch: ${runner.path}`);
  }
}

for (const nativeHelper of [
  "shanghao-core.exe",
  "ShangHao.PhoneAudio.exe",
  "ShangHao.PhoneInput.exe",
]) {
  const nativeHelperPath = path.join(resourcesDirectory, "native", nativeHelper);
  await access(nativeHelperPath);
  if ((await stat(nativeHelperPath)).size < 1024) {
    throw new Error(`Packaged native helper is incomplete: ${nativeHelper}`);
  }
}

const entries = listPackage(archivePath, { isPack: false });
const normalizedEntries = entries.map((entry) => entry.replaceAll("\\", "/"));
if (!normalizedEntries.includes("/dist/overlay.html"))
  throw new Error("Dedicated overlay entry is missing");
const fontEntries = normalizedEntries.filter((entry) => entry.endsWith(".woff2"));
const targetUiohook = "/node_modules/uiohook-napi/prebuilds/win32-x64/uiohook-napi.node";
if (!normalizedEntries.some((entry) => entry.endsWith(targetUiohook))) {
  throw new Error("Packaged Windows x64 mouse shortcut addon is missing");
}
if (
  normalizedEntries.some((entry) =>
    /\/node_modules\/uiohook-napi\/prebuilds\/(?!win32-x64\/)[^/]+\//.test(entry),
  )
) {
  throw new Error("Packaged uiohook addon contains a non-target platform binary");
}
if (normalizedEntries.some((entry) => /\/node_modules\/@private-voice\/[^/]+\/src\//.test(entry))) {
  throw new Error("Packaged workspace dependency contains unused TypeScript source");
}
if (
  normalizedEntries.some((entry) =>
    entry.includes("/node_modules/@cloudbase/js-sdk/miniprogram_dist/"),
  )
) {
  throw new Error("Packaged Windows client contains CloudBase mini-program distribution");
}

const rendererScriptEntries = entries.filter((entry) => {
  const normalizedEntry = entry.replaceAll("\\", "/");
  return normalizedEntry.includes("/dist/assets/") && normalizedEntry.endsWith(".js");
});
const rendererSource = rendererScriptEntries
  .map((entry) => extractFile(archivePath, entry.replace(/^[\\/]/, "")).toString("utf8"))
  .join("\n");
if (
  !rendererSource.includes("shanghao-d3ga95tc8224e727a") ||
  !rendererSource.includes("ap-shanghai") ||
  !rendererSource.includes("eyJhbGci")
) {
  throw new Error(
    "Packaged CloudBase client configuration is missing; refusing to publish a build that cannot log in",
  );
}

if (fontEntries.length === 0) throw new Error("Offline Noto Sans SC font was not bundled");

for (const [assetName, minimumBytes] of [
  ["df_bg.wasm", 9_000_000],
  ["DeepFilterNet3_onnx.tar.gz", 7_000_000],
]) {
  const assetPath = path.join(resourcesDirectory, "deepfilter", assetName);
  await access(assetPath);
  if ((await stat(assetPath)).size < minimumBytes) {
    throw new Error(`DeepFilterNet asset is incomplete: ${assetName}`);
  }
}

for (const licenseName of [
  "THIRD_PARTY_NOTICES.md",
  "deepfilternet3-noise-filter-APACHE-2.0.txt",
  "NotoSansSC-OFL-1.1.txt",
]) {
  const licensePath = path.join(resourcesDirectory, "licenses", licenseName);
  await access(licensePath);
  if ((await readFile(licensePath, "utf8")).trim().length === 0) {
    throw new Error(`Packaged license is empty: ${licenseName}`);
  }
}

const quickMessageDirectory = path.join(resourcesDirectory, "quick-messages");
const quickMessageFiles = await listFilesRecursively(quickMessageDirectory);
if (quickMessageFiles.length !== 55) {
  throw new Error(`Expected 55 quick-message AAC files, found ${quickMessageFiles.length}`);
}
const studioAudioFiles = new Set(
  studioManifest.audioPacks.flatMap(({ clips }) =>
    clips.map(({ url }) => {
      if (!url.startsWith("../quick-messages/")) throw new Error("Invalid studio audio URL");
      return path.resolve(studioDirectory, decodeURIComponent(url));
    }),
  ),
);
if (
  studioAudioFiles.size !== quickMessageFiles.length ||
  quickMessageFiles.some((file) => !studioAudioFiles.has(file))
) {
  throw new Error("Studio audio catalog does not match the bundled quick-message audio");
}
for (const filePath of quickMessageFiles) {
  if (path.extname(filePath).toLowerCase() !== ".aac") {
    throw new Error(`Quick-message pack contains a non-AAC file: ${path.basename(filePath)}`);
  }
  const header = (await readFile(filePath)).subarray(0, 2);
  if (header[0] !== 0xff || ((header[1] ?? 0) & 0xf0) !== 0xf0) {
    throw new Error(`Quick-message pack contains an invalid AAC file: ${path.basename(filePath)}`);
  }
}

console.log(
  `Packaged runtime verified: CloudBase login config, AI runner integrity, native helpers, ${fontEntries.length} font files, DeepFilterNet assets, ${quickMessageFiles.length} AAC voice clips, and all licenses`,
);
