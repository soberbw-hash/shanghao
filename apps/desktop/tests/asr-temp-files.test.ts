import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createAsrTemporaryWavPath, pruneStaleAsrTempFiles } from "../src/main/asr-temp-files";

test("ASR temporary WAV names are unique for concurrent chunks", () => {
  const first = createAsrTemporaryWavPath("recording-a", 0, "C:\\temp");
  const second = createAsrTemporaryWavPath("recording-a", 0, "C:\\temp");
  assert.notEqual(first, second);
  assert.match(path.basename(first), /^[a-f0-9]{20}-0-\d+-[a-f0-9-]{36}\.wav$/u);
});

test("cleanup only removes old owned regular files and preserves recent or unrelated data", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-asr-prune-test-"));
  const now = Date.now();
  const old = path.join(directory, `${"a".repeat(20)}-0-1234.wav`);
  const oldUnique = createAsrTemporaryWavPath("older", 1000, directory);
  const recent = createAsrTemporaryWavPath("recent", 0, directory);
  const unrelated = path.join(directory, "my-recording.wav");
  try {
    await writeFile(old, "old temp");
    await writeFile(oldUnique, "old unique temp");
    await writeFile(recent, "active temp");
    await writeFile(unrelated, "user data");
    const oldTime = new Date(now - 61 * 24 * 60 * 60 * 1_000);
    await utimes(old, oldTime, oldTime);
    await utimes(oldUnique, oldTime, oldTime);
    await utimes(unrelated, oldTime, oldTime);

    const result = await pruneStaleAsrTempFiles(directory, now, () => false);
    assert.equal(result.removed, 2);
    assert.equal(result.removedBytes, 23);
    await assert.rejects(readFile(old), { code: "ENOENT" });
    await assert.rejects(readFile(oldUnique), { code: "ENOENT" });
    assert.equal(await readFile(recent, "utf8"), "active temp");
    assert.equal(await readFile(unrelated, "utf8"), "user data");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("manual cleanup previews abandoned files without erasing live or recent legacy files", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-asr-manual-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const active = createAsrTemporaryWavPath("active", 0, directory);
  const inactivePid = process.pid + 100;
  const abandoned = createAsrTemporaryWavPath("abandoned", 0, directory).replace(
    `-0-${process.pid}-`,
    `-0-${inactivePid}-`,
  );
  const legacy = path.join(directory, `${"a".repeat(20)}-0-${inactivePid}.wav`);
  for (const file of [active, abandoned, legacy]) await writeFile(file, "temporary");
  const now = Date.now() + 1_000;
  const isLive = (pid: number) => pid === process.pid;
  const preview = await pruneStaleAsrTempFiles(directory, now, isLive, {
    staleAfterMs: 0,
    preview: true,
  });
  assert.equal(preview.removed, 1);
  assert.equal(await readFile(abandoned, "utf8"), "temporary");
  assert.equal(
    (await pruneStaleAsrTempFiles(directory, now, isLive, { staleAfterMs: 0 })).removed,
    1,
  );
  await assert.rejects(readFile(abandoned), { code: "ENOENT" });
  assert.equal(await readFile(active, "utf8"), "temporary");
  assert.equal(await readFile(legacy, "utf8"), "temporary");
});
