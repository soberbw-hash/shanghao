import { createPublicKey, verify } from "node:crypto";
import semver from "semver";
import { RIFTKIT_ID, RIFTKIT_RELEASES_URL } from "@private-voice/shared";
import { fetchRiftKitAsset, riftKitInstallerName } from "./riftkit-installer";

export type RiftKitRelease = { version: string; url: string; size: number; sha256: string };
export type RiftKitReleaseCheck = { publishedVersion: string; verified?: RiftKitRelease };
const firstInstallManifest = "first-install.json";
const publisherKey = "a7f8fb0bf4944bef92e869884d04f138aa6bb8297f9986eb8f7fd446cf1dec8b";
const maxManifestBytes = 16 * 1024;
const releaseApi = "https://api.github.com/repos/soberbw-hash/ShangHao-RiftKit/releases/latest";
type ReleaseAsset = { name?: unknown; size?: unknown; digest?: unknown };

const releaseVersion = (version: unknown): version is string =>
  typeof version === "string" &&
  /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) &&
  Boolean(semver.valid(version));

export function verifyRiftKitRelease(
  manifest: unknown,
  publicKey: string,
  asset: ReleaseAsset,
): RiftKitRelease {
  if (!manifest || typeof manifest !== "object" || !/^[a-f0-9]{64}$/i.test(publicKey))
    throw new Error("riftkit_update_trust_missing");
  const {
    schemaVersion,
    productId,
    version,
    arch,
    artifactName,
    sha256,
    signatureHex,
    downloadUrl,
  } = manifest as Record<string, unknown>;
  const { size, digest } = asset;
  if (
    schemaVersion !== 2 ||
    productId !== RIFTKIT_ID ||
    !releaseVersion(version) ||
    arch !== "x86_64" ||
    artifactName !== riftKitInstallerName(version) ||
    asset.name !== artifactName ||
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > 256 * 1024 * 1024 ||
    typeof sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    (digest != null && digest !== `sha256:${sha256}`) ||
    typeof signatureHex !== "string" ||
    !/^[a-f0-9]{128}$/i.test(signatureHex)
  )
    throw new Error("riftkit_update_manifest_invalid");
  const url = `${RIFTKIT_RELEASES_URL}/download/v${version}/${artifactName}`;
  if (downloadUrl !== url) throw new Error("riftkit_update_manifest_invalid");
  const key = createPublicKey({
    format: "der",
    type: "spki",
    key: Buffer.from(`302a300506032b6570032100${publicKey}`, "hex"),
  });
  if (
    !verify(
      null,
      Buffer.from(`${productId}|${version}|${arch}|${artifactName}|${sha256}`),
      key,
      Buffer.from(signatureHex, "hex"),
    )
  )
    throw new Error("riftkit_update_signature_invalid");
  return { version, size, sha256, url };
}

async function readReleaseJson(response: Response | undefined, maxBytes: number): Promise<unknown> {
  if (!response?.ok || !response.body) {
    await response?.body?.cancel();
    throw new Error("riftkit_update_feed_unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) throw new Error("riftkit_update_manifest_too_large");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function fetchRiftKitRelease(): Promise<RiftKitReleaseCheck> {
  let metadata: { tag_name?: unknown; assets?: ReleaseAsset[] } | null;
  try {
    metadata = (await readReleaseJson(
      await fetch(releaseApi, {
        signal: AbortSignal.timeout(9000),
        redirect: "error",
        headers: { Accept: "application/vnd.github+json" },
      }),
      256 * 1024,
    )) as typeof metadata;
  } catch {
    return fetchStableInstaller();
  }
  const version = typeof metadata?.tag_name === "string" ? metadata.tag_name.replace(/^v/, "") : "";
  if (!releaseVersion(version)) throw new Error("riftkit_release_metadata_invalid");
  if (!Array.isArray(metadata?.assets)) return { publishedVersion: version };
  const installer = metadata.assets.find((asset) => asset?.name === riftKitInstallerName(version));
  if (!installer || !metadata.assets.some((asset) => asset?.name === firstInstallManifest))
    return { publishedVersion: version };
  const manifest = await readReleaseJson(
    await fetchRiftKitAsset(
      `${RIFTKIT_RELEASES_URL}/download/v${version}/${firstInstallManifest}`,
      AbortSignal.timeout(12_000),
    ),
    maxManifestBytes,
  );
  const verified = verifyRiftKitRelease(manifest, publisherKey, installer);
  if (verified.version !== version) throw new Error("riftkit_release_version_mismatch");
  return { publishedVersion: version, verified };
}

// GitHub's anonymous API can be rate-limited for an entire shared network.
async function fetchStableInstaller(): Promise<RiftKitReleaseCheck> {
  const manifest = (await readReleaseJson(
    await fetchRiftKitAsset(
      `${RIFTKIT_RELEASES_URL}/latest/download/${firstInstallManifest}`,
      AbortSignal.timeout(12_000),
    ),
    maxManifestBytes,
  )) as { version?: unknown } | null;
  const version = manifest?.version;
  if (!releaseVersion(version)) throw new Error("riftkit_release_metadata_invalid");
  const name = riftKitInstallerName(version);
  const response = await fetchRiftKitAsset(
    `${RIFTKIT_RELEASES_URL}/download/v${version}/${name}`,
    AbortSignal.timeout(12_000),
    undefined,
    "HEAD",
  );
  if (!response?.ok) throw new Error("riftkit_update_feed_unavailable");
  const size = Number(response.headers.get("content-length"));
  return {
    publishedVersion: version,
    verified: verifyRiftKitRelease(manifest, publisherKey, { name, size }),
  };
}
