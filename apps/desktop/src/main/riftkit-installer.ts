import { createHash } from "node:crypto";
import { open, unlink } from "node:fs/promises";
import { RIFTKIT_RELEASES_URL } from "@private-voice/shared";

export const RIFTKIT_INSTALLER_VERSION = "0.7.0";
export const riftKitInstallerName = (version: string) =>
  `ShangHao-RiftKit-${version}-x64-setup.exe`;
export const bootstrapRiftKitInstaller = {
  version: RIFTKIT_INSTALLER_VERSION,
  url: `${RIFTKIT_RELEASES_URL}/download/v${RIFTKIT_INSTALLER_VERSION}/${riftKitInstallerName(RIFTKIT_INSTALLER_VERSION)}`,
  size: 15_218_496,
  sha256: "76163b9852ccb0d0564cd6e5eaec38b92b974c05a0925b80460329fb39e7b80d",
};

export async function fetchRiftKitAsset(
  source: string,
  signal: AbortSignal,
  fetcher = globalThis.fetch,
  method: "GET" | "HEAD" = "GET",
) {
  let url = new URL(source);
  let response: Response | undefined;
  for (let redirect = 0; redirect < 4; redirect++) {
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      ![
        "github.com",
        "release-assets.githubusercontent.com",
        "objects.githubusercontent.com",
      ].includes(url.hostname)
    )
      throw new Error("riftkit_download_origin");
    response = await fetcher(url, { method, signal, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    await response.body?.cancel();
    response = undefined;
    if (!location) break;
    url = new URL(location, url);
  }
  return response;
}

export async function downloadRiftKitInstaller(
  target: string,
  fetcher = globalThis.fetch,
  asset: { url: string; size: number; sha256: string } = bootstrapRiftKitInstaller,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const response = await fetchRiftKitAsset(asset.url, AbortSignal.timeout(300_000), fetcher);
  if (!response?.ok || !response.body) {
    await response?.body?.cancel();
    throw new Error("riftkit_download_failed");
  }
  const input = response.body.getReader();
  const hash = createHash("sha256");
  let total = 0;
  let created = false;
  let verified = false;
  try {
    const file = await open(target, "wx");
    created = true;
    try {
      for (;;) {
        const { done, value } = await input.read();
        if (done) break;
        total += value.length;
        if (total > asset.size) throw new Error("riftkit_installer_size");
        hash.update(value);
        await file.writeFile(value);
        onProgress?.(Math.floor((total / asset.size) * 100));
      }
      if (total !== asset.size || hash.digest("hex") !== asset.sha256)
        throw new Error("riftkit_installer_integrity");
    } finally {
      await file.close();
    }
    verified = true;
  } finally {
    await input.cancel().catch(() => undefined);
    if (created && !verified) await unlink(target).catch(() => undefined);
  }
}
