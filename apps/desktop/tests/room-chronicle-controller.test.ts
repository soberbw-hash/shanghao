import assert from "node:assert/strict";
import test from "node:test";
import { ROOM_CHRONICLE_SOLO_GRACE_MS as soloGrace } from "@private-voice/shared";
import { RoomChronicleController } from "../../../packages/signaling/src/room-chronicle-controller";
import type { ChronicleStateMessage } from "../../../packages/signaling/src/protocol";

test("two connected members start a chronicle once, while a stopped session stays stopped", () => {
  const controller = new RoomChronicleController();
  controller.configure(
    {
      speechService: {
        isConfigured: () => true,
        transcribe: async () => ({ text: "", modelName: "test" }),
      },
      textService: { isConfigured: () => true, execute: async () => '{"text":""}' },
    },
    () => undefined,
  );
  try {
    controller.sync(`temp_${"a".repeat(32)}`, ["a", "b"]);
    assert.equal(controller.sessions.snapshot(`temp_${"a".repeat(32)}`, "a"), undefined);
    controller.sync("main", ["a"]);
    assert.equal(controller.sessions.snapshot("main", "a"), undefined);
    controller.sync("main", ["a", "b"]);
    const session = controller.sessions.snapshot("main", "a")!;
    assert.deepEqual(session.participants, [], "automatic startup does not falsely claim consent");
    controller.sync("main", ["a", "b", "c"]);
    assert.equal(controller.sessions.snapshot("main", "c")?.sessionId, session.sessionId);
    controller.handle(
      "main",
      "a",
      ["a", "b", "c"],
      {
        type: "chronicle_control",
        roomId: "main",
        peerId: "a",
        action: "stop",
        sessionId: session.sessionId,
      },
      () => {},
    );
    controller.sync("main", ["a", "b"]);
    assert.equal(controller.sessions.snapshot("main", "a"), undefined);
    controller.sync("main", ["a"]);
    controller.sync("main", ["a", "b"]);
    assert.ok(controller.sessions.snapshot("main", "a"));
  } finally {
    controller.dispose();
  }
});

test("solo timeout survives repeated snapshots, cancels on return and starts a fresh session on the next gathering", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const controller = new RoomChronicleController();
  const ended: string[] = [];
  controller.configure(
    {
      speechService: {
        isConfigured: () => true,
        transcribe: async () => ({ text: "", modelName: "test" }),
      },
      textService: { isConfigured: () => true, execute: async () => '{"text":""}' },
    },
    (roomId, stopped) => {
      if (stopped) ended.push(roomId);
    },
  );
  try {
    controller.sync("main", ["a", "b"]);
    controller.sync("side", ["x", "y"]);
    const original = controller.sessions.snapshot("main", "a")!.sessionId;
    controller.sync("main", ["a"]);
    t.mock.timers.tick(soloGrace - 1);
    controller.sync("main", ["a", "b"]);
    t.mock.timers.tick(1);
    assert.equal(controller.sessions.snapshot("main", "a")?.sessionId, original);

    controller.sync("main", ["a"]);
    t.mock.timers.tick(soloGrace - 1);
    controller.sync("main", ["a"]);
    assert.equal(controller.sessions.snapshot("main", "a")?.sessionId, original);
    t.mock.timers.tick(1);
    assert.equal(controller.sessions.snapshot("main", "a"), undefined);
    assert.deepEqual(ended, ["main"]);
    assert.ok(controller.sessions.snapshot("side", "x"));
    controller.sync("main", ["a", "c"]);
    assert.notEqual(controller.sessions.snapshot("main", "a")?.sessionId, original);

    controller.sync("main", ["a"]);
    controller.sync("main", []);
    t.mock.timers.tick(soloGrace);
    assert.deepEqual(ended, ["main"], "empty room has already torn down its session");
    controller.sync("side", ["x"]);
    controller.dispose();
    t.mock.timers.tick(soloGrace);
    assert.deepEqual(ended, ["main"], "server shutdown cancels pending stop notifications");
  } finally {
    controller.dispose();
  }
});

test("automatic chronicle does not start without configured cloud services", () => {
  const controller = new RoomChronicleController();
  controller.sync("main", ["a", "b"]);
  assert.equal(controller.sessions.snapshot("main", "a"), undefined);
  controller.dispose();
});

test("legacy chronicle name overrides do not replace the authenticated speaker name", async () => {
  const controller = new RoomChronicleController();
  const id = controller.sessions.start("main", "a", ["a"]);
  controller.sessions.participate("main", id, "a", true);
  const names: string[] = [];
  (
    controller as unknown as {
      processor: { submit: (message: unknown, name: string) => Promise<void> };
    }
  ).processor = {
    submit: async (_message, name) => {
      names.push(name);
    },
  };
  const part = {
    type: "chronicle_audio" as const,
    roomId: "main",
    peerId: "a",
    sessionId: id,
    chunkId: "one",
    startedAt: Date.now(),
    durationMs: 1000,
    mime: "audio/webm" as const,
    data: "YXVkaW8=",
  };
  await controller.audio({ ...part, speakerName: "小尤" }, "Sober", () => {});
  await controller.audio(part, "Sober", () => {});
  assert.deepEqual(names, ["Sober", "Sober"]);
});

test("speech quota failures remain distinguishable from a connection failure", async () => {
  const controller = new RoomChronicleController();
  controller.configure(
    {
      speechService: {
        isConfigured: () => true,
        transcribe: async () => {
          throw Error("cloud_asr_http_402");
        },
      },
      textService: { isConfigured: () => true, execute: async () => '{"text":"unused"}' },
    },
    () => undefined,
  );
  try {
    controller.handle(
      "main",
      "a",
      ["a"],
      { type: "chronicle_control", roomId: "main", peerId: "a", action: "start" },
      () => undefined,
    );
    const sessionId = controller.sessions.snapshot("main", "a")!.sessionId;
    let response: ChronicleStateMessage | undefined;
    await controller.audio(
      {
        type: "chronicle_audio",
        roomId: "main",
        peerId: "a",
        sessionId,
        chunkId: "synthetic",
        startedAt: Date.now(),
        durationMs: 1000,
        mime: "audio/webm",
        data: "YXVkaW8=",
      },
      "甲",
      (message) => {
        response = message;
      },
    );
    assert.equal(response?.error, "chronicle_speech_quota");
    assert.equal(response?.state?.summaryIntervalMs, 180_000);
    assert.deepEqual(response?.state?.entries, []);
  } finally {
    controller.dispose();
  }
});
