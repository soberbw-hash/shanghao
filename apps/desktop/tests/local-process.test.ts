import assert from "node:assert/strict";
import test from "node:test";

import { runLocalProcess } from "../src/main/local-process";

test("long child process output retains bounded tails", async () => {
  const result = await runLocalProcess(
    process.execPath,
    [
      "-e",
      "process.stdout.write('a'.repeat(2*1024*1024)+'END');process.stderr.write('b'.repeat(256*1024)+'ERR')",
    ],
    { timeoutMs: 10_000 },
  );
  assert.equal(result.stdout.length, 1024 * 1024);
  assert.ok(result.stdout.endsWith("END"));
  assert.equal(result.stderr.length, 64 * 1024);
  assert.ok(result.stderr.endsWith("ERR"));
});

test("an early stdin close preserves the child process exit and error", async () => {
  await assert.rejects(
    runLocalProcess(
      process.execPath,
      ["-e", "process.stderr.write('closed early');process.exit(17)"],
      {
        input: "x".repeat(4 * 1024 * 1024),
        timeoutMs: 10_000,
      },
    ),
    /ai_runtime_exit_17: closed early/,
  );
});
