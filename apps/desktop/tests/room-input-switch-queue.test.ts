import assert from "node:assert/strict";
import test from "node:test";
import { RoomInputSwitchQueue } from "../src/renderer/src/features/audio/RoomInputSwitchQueue";

test("a blocked old room cannot delay a new room, while switches in the new room remain ordered", async () => {
  const queue = new RoomInputSwitchQueue();
  const calls: string[] = [];
  let finishOld!: () => void;
  let finishNew!: () => void;
  const old = queue.enqueue(
    1,
    () =>
      new Promise<void>((resolve) => {
        finishOld = resolve;
      }),
  );
  await Promise.resolve();
  const first = queue.enqueue(2, async () => {
    calls.push("new-start");
    await new Promise<void>((resolve) => {
      finishNew = resolve;
    });
    calls.push("new-finish");
  });
  const second = queue.enqueue(2, async () => {
    calls.push("second");
  });
  await Promise.resolve();
  assert.deepEqual(calls, ["new-start"]);
  finishNew();
  await Promise.all([first, second]);
  assert.deepEqual(calls, ["new-start", "new-finish", "second"]);
  finishOld();
  await old;
});
