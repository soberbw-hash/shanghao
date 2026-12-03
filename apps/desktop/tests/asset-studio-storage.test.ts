import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createAssetStudioStorage } from "../src/main/asset-studio-storage";
import { createRecordingPlaybackActivity } from "../src/main/recording-playback-activity";

const day = 86_400_000;

test("optional studio retains real use across restart and source update and protects an open studio", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "studio-storage-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const source = path.join(folder, "source");
  const profile = path.join(folder, "profile");
  const root = path.join(profile, "managed-package");
  await mkdir(path.join(source, "assets"), { recursive: true });
  await mkdir(profile);
  await writeFile(path.join(profile, "reviews.json"), "original user reviews");
  await writeFile(path.join(source, "manifest.json"), '{"version":"1"}');
  await writeFile(path.join(source, "index.html"), '<img src="../app.asar/dist/assets/test.webp">');
  await writeFile(
    path.join(source, "assets", "product.css"),
    'body{background:url("../../app.asar/dist/assets/test.webp")}',
  );
  let now = 100 * day;
  const storage = () => createAssetStudioStorage(root, source, () => now);
  assert.deepEqual(await storage().status(), { installed: false, canInstall: true });
  await storage().install();
  assert.equal(
    await storage()
      .status()
      .then((state) => state.installed),
    true,
  );
  const first = await storage().open();
  await first.markOpened();
  assert.match(
    await readFile(path.join(first.directory, "index.html"), "utf8"),
    /src="file:\/\/\//,
  );
  assert.equal(
    await storage()
      .inspect(now)
      .then((value) => value!.eligible),
    false,
  );
  await assert.rejects(storage().clean(now), /asset_studio_busy/);
  await first.release();
  now += 31 * day;
  await writeFile(path.join(source, "manifest.json"), '{"version":"2"}');
  assert.equal(
    await storage()
      .inspect(now - 30 * day)
      .then((value) => value!.eligible),
    true,
  );
  assert.equal(await storage().clean(now - 60 * day), undefined);
  // Explicitly refreshing installed files in place also leaves activity alone.
  await storage().install();
  assert.equal(
    await storage()
      .inspect(now - 30 * day)
      .then((value) => value!.lastUsedAt),
    100 * day,
  );
  now += 30 * day;
  assert.ok(await storage().clean(now - 60 * day));
  assert.equal(
    await storage()
      .status()
      .then((state) => state.installed),
    false,
  );
  assert.equal(await readFile(path.join(profile, "reviews.json"), "utf8"), "original user reviews");
  assert.equal(await readFile(path.join(source, "manifest.json"), "utf8"), '{"version":"2"}');
});

test("asset storage resolves the trusted profile base while rejecting links within it", async (t) => {
  const fixture = await mkdtemp(path.join(tmpdir(), "studio-storage-alias-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const base = path.join(fixture, "base");
  const alias = path.join(fixture, "alias");
  const source = path.join(fixture, "source");
  const root = path.join(alias, "profile", "managed-package");
  await mkdir(base);
  await symlink(base, alias, "junction");
  await mkdir(path.join(source, "assets"), { recursive: true });
  await writeFile(path.join(source, "index.html"), "<main></main>");
  await writeFile(path.join(source, "assets", "product.css"), "");
  await writeFile(path.join(source, "manifest.json"), '{"version":"1"}');
  const storage = createAssetStudioStorage(root, source);
  await storage.install();
  assert.equal((await storage.status()).installed, true);
  await rm(path.join(root, "installed"), { recursive: true });
  await symlink(source, path.join(root, "installed"), "junction");
  await assert.rejects(storage.status(), /asset_studio_invalid_directory/);
  assert.equal(await readFile(path.join(source, "manifest.json"), "utf8"), '{"version":"1"}');
});

test("recording activity persists independently of the recording and startup", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "recording-usage-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const activity = createRecordingPlaybackActivity(folder);
  assert.equal(await activity.lastPlayed("old-recording"), 0);
  await activity.mark("old-recording");
  const played = await activity.lastPlayed("old-recording");
  assert.ok(played > Date.now() - day);
  assert.equal(await createRecordingPlaybackActivity(folder).lastPlayed("old-recording"), played);
  assert.equal(await activity.lastPlayed("other-recording"), 0);
});
