import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { RIFTKIT_ID, RIFTKIT_RELEASES_URL } from "@private-voice/shared";
import { bootstrapRiftKitInstaller, downloadRiftKitInstaller } from "../src/main/riftkit-installer";
import { withRiftKit } from "../src/main/riftkit-pipe";
import { verifyRiftKitRelease } from "../src/main/riftkit-updates";
import { RiftKitToolbox } from "../src/main/riftkit-toolbox";
import { RiftKitSession, type ManagedRiftKit } from "../src/main/riftkit-session";
import { readRiftKitPipeOwner } from "../src/main/riftkit-managed-process";

test(
  "the Windows shutdown check identifies the process behind the exact named pipe",
  {
    skip: process.platform !== "win32",
  },
  async (t) => {
    const pipeName = `ShangHao.RiftKit.fixture-${randomUUID()}`;
    const server = createServer((socket) => {
      socket.resume();
    });
    server.listen(`\\\\.\\pipe\\${pipeName}`);
    await once(server, "listening");
    t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
    assert.equal(await readRiftKitPipeOwner(pipeName), process.pid);
  },
);

test("resident RiftKit launches once for League and closes when its ShangHao account signs out", async () => {
  let launches = 0;
  let closes = 0;
  let running = false;
  const session = new RiftKitSession(async (wanted) => {
    assert.equal(wanted(), true);
    launches++;
    running = true;
    return {
      isRunning: () => running,
      close: async () => {
        running = false;
        closes++;
      },
    };
  });
  await session.sync("account-a", true, false);
  assert.equal(launches, 0);
  await session.sync("account-a", true, true);
  await session.sync("account-a", true, true);
  assert.equal(launches, 1);
  await session.sync("account-a", true, false);
  assert.equal(closes, 0);
  await session.sync(undefined, true, false);
  assert.equal(closes, 1);
  await session.sync(undefined, true, true);
  assert.equal(launches, 1);
  await session.sync("account-b", false, true);
  assert.equal(launches, 1);
});

test("a RiftKit launch that completes after logout is closed and belongs to the old session", async () => {
  let launched!: (process: ManagedRiftKit) => void;
  let closes = 0;
  const process = new Promise<ManagedRiftKit>((resolve) => {
    launched = resolve;
  });
  const session = new RiftKitSession(async () => process);
  const starting = session.sync("account-a", true, true);
  await Promise.resolve();
  const signingOut = session.sync(undefined, true, true);
  launched({
    isRunning: () => true,
    close: async () => {
      closes++;
    },
  });
  await Promise.all([starting, signingOut]);
  assert.equal(closes, 1);
  assert.equal(session.hasWork, false);
});

test("an explicit toolbox launch follows the account only while resident mode is enabled", async () => {
  let closes = 0;
  const session = new RiftKitSession(async () => undefined);
  await session.sync("account-a", false, false);
  await session.open(async (scope) => assert.equal(scope, undefined));
  await session.sync("account-a", true, false);
  await session.open(async (scope) => {
    assert.ok(scope?.stillWanted());
    await scope.adopt({
      isRunning: () => true,
      close: async () => {
        closes++;
      },
    });
  });
  await session.sync(undefined, true, false);
  assert.equal(closes, 1);
});

test(
  "startup checks with the toolbox closed and applies the verified release silently once idle",
  {
    skip: process.platform !== "win32" || process.arch !== "x64",
  },
  async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    const events = createServer();
    let version = "0.3.0";
    let activeCall = true;
    let runs = 0;
    const release = {
      version: "0.5.0",
      url: "https://github.com/test",
      size: 12,
      sha256: "c".repeat(64),
    };
    const toolbox = new RiftKitToolbox("3.5.1", () => activeCall, {
      readPairingToken: async () => undefined,
      readInstallation: async () => ({
        executable: "C:/fixture/ShangHao-RiftKit.exe",
        installedVersion: version,
      }),
      fetchRelease: async () => {
        events.emit("checked");
        return { publishedVersion: release.version, verified: release };
      },
      isRunning: async () => false,
      download: async (_target, _fetch, input) => {
        assert.deepEqual(input, release);
      },
      run: async (_executable, options) => {
        assert.equal(options?.silent, true);
        version = release.version;
        runs++;
        events.emit("installed");
      },
    });
    t.after(toolbox.start());
    const checked = once(events, "checked");
    t.mock.timers.tick(8_000);
    await checked;
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(runs, 0);
    assert.equal((await toolbox.status()).update?.phase, "available");
    activeCall = false;
    const installed = once(events, "installed");
    t.mock.timers.tick(22_000);
    await installed;
    assert.equal(runs, 1);
    assert.equal((await toolbox.status()).installedVersion, "0.5.0");
    assert.equal((await toolbox.status()).update, undefined);
  },
);

test("background upgrades accept only the publisher's signed Windows installer manifest", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pin = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
  const manifest = {
    schemaVersion: 2,
    productId: RIFTKIT_ID,
    version: "0.7.0",
    arch: "x86_64",
    artifactName: "ShangHao-RiftKit-0.7.0-x64-setup.exe",
    sha256: "c".repeat(64),
    downloadUrl: `${RIFTKIT_RELEASES_URL}/download/v0.7.0/ShangHao-RiftKit-0.7.0-x64-setup.exe`,
  };
  const input = [
    manifest.productId,
    manifest.version,
    manifest.arch,
    manifest.artifactName,
    manifest.sha256,
  ].join("|");
  const asset = { name: manifest.artifactName, size: 120, digest: `sha256:${manifest.sha256}` };
  const signed = {
    ...manifest,
    signatureHex: sign(null, Buffer.from(input), privateKey).toString("hex"),
  };
  assert.deepEqual(verifyRiftKitRelease(signed, pin, asset), {
    version: "0.7.0",
    size: asset.size,
    sha256: manifest.sha256,
    url: manifest.downloadUrl,
  });
  for (const modified of [
    { schemaVersion: 1 },
    { productId: "com.example.tool" },
    { sha256: "b".repeat(64) },
    { arch: "arm64" },
    { artifactName: "ShangHao-RiftKit-0.7.0-win64.exe" },
    { downloadUrl: "https://example.com/installer.exe" },
  ])
    assert.throws(() => verifyRiftKitRelease({ ...signed, ...modified }, pin, asset));
  assert.throws(() =>
    verifyRiftKitRelease(signed, pin, { ...asset, digest: `sha256:${"f".repeat(64)}` }),
  );
  assert.throws(() => verifyRiftKitRelease(signed, pin, { ...asset, size: 0 }));
  assert.throws(() => verifyRiftKitRelease(signed, "", asset), /riftkit_update_trust_missing/);
});

test(
  "first installation uses the pinned 0.7.0 fallback when release metadata is unavailable",
  { skip: process.platform !== "win32" || process.arch !== "x64" },
  async () => {
    let installed = false;
    const toolbox = new RiftKitToolbox("3.5.1", undefined, {
      readPairingToken: async () => undefined,
      readInstallation: async () =>
        installed
          ? {
              executable: "C:/fixture/ShangHao-RiftKit.exe",
              installedVersion: bootstrapRiftKitInstaller.version,
            }
          : undefined,
      fetchRelease: async () => {
        throw new Error("network unavailable");
      },
      isRunning: async () => false,
      download: async (_target, _fetch, asset) =>
        assert.deepEqual(asset, bootstrapRiftKitInstaller),
      run: async () => {
        installed = true;
      },
    });
    const status = await toolbox.install();
    assert.equal(status.installedVersion, "0.7.0");
    assert.equal(status.availability, "installed");
  },
);

test("the Toolbox stages only the exact verified installer and rejects foreign redirects", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "shanghao-riftkit-installer-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bytes = Buffer.from("isolated installer fixture");
  const target = path.join(directory, "installer.exe");
  const asset = {
    url: "https://github.com/soberbw-hash/ShangHao-RiftKit/releases/download/test/tool.exe",
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const good = async (input: RequestInfo | URL) =>
    String(input) === asset.url
      ? Response.redirect("https://release-assets.githubusercontent.com/test-fixture")
      : new Response(bytes);
  await downloadRiftKitInstaller(target, good, asset);
  assert.deepEqual(await readFile(target), bytes);
  const invalid = path.join(directory, "invalid.exe");
  await assert.rejects(
    downloadRiftKitInstaller(invalid, good, { ...asset, sha256: "0".repeat(64) }),
    /riftkit_installer_integrity/,
  );
  await assert.rejects(readFile(invalid), { code: "ENOENT" });
  await assert.rejects(downloadRiftKitInstaller(target, good, asset), { code: "EEXIST" });
  assert.deepEqual(await readFile(target), bytes);
  await assert.rejects(
    downloadRiftKitInstaller(
      invalid,
      async () => Response.redirect("https://other.invalid/tool.exe"),
      asset,
    ),
    /riftkit_download_origin/,
  );
});

test("the Toolbox negotiates RiftKit v1 before focusing, syncing theme or reading update status", async (t) => {
  const pipe =
    process.platform === "win32"
      ? `\\\\.\\pipe\\shanghao-toolbox-test-${randomUUID()}`
      : path.join(tmpdir(), `riftkit-${randomUUID()}.sock`);
  const commands: string[] = [];
  let product = RIFTKIT_ID as string;
  const token = "a".repeat(48);
  const server = createServer((socket) => {
    socket.setEncoding("utf8");
    let input = "";
    socket.on("data", (chunk: string) => {
      input += chunk;
      const end = input.indexOf("\n");
      if (end < 0) return;
      const value = JSON.parse(input.slice(0, end));
      input = input.slice(end + 1);
      commands.push(value.method);
      const result =
        value.method === "hello"
          ? {
              productId: product,
              appVersion: "0.7.0",
              protocolVersion: "1.0",
              capabilities: ["showWindow", "setTheme", "getUpdateStatus"],
            }
          : value.method === "getUpdateStatus"
            ? { phase: "staged", latestVersion: "0.8.0" }
            : {};
      const accepted =
        value.method !== "hello" ||
        (value.payload.pairingToken === token && value.payload.hostVersion === "3.5.1");
      const reply =
        JSON.stringify({
          protocolVersion: "1.0",
          requestId: value.requestId,
          type: "response",
          success: accepted,
          result,
        }) + "\n";
      socket.write(reply.slice(0, 15));
      socket.write(reply.slice(15));
    });
  });
  server.listen(pipe);
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const status = await withRiftKit(
    token,
    "3.5.1",
    async (version, request, capabilities) => {
      assert.equal(version, "0.7.0");
      assert.ok(capabilities.includes("showWindow"));
      await request("showWindow");
      await request("setTheme", { theme: "dark" });
      return request("getUpdateStatus");
    },
    pipe,
  );
  assert.deepEqual(status, { phase: "staged", latestVersion: "0.8.0" });
  assert.deepEqual(commands.splice(0), ["hello", "showWindow", "setTheme", "getUpdateStatus"]);
  product = "unexpected-product";
  await assert.rejects(
    withRiftKit(token, "3.5.1", (_version, request) => request("focusWindow"), pipe),
    /riftkit_identity_mismatch/,
  );
  assert.deepEqual(commands, ["hello"]);
});
