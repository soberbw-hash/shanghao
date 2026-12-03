import assert from "node:assert/strict";
import test from "node:test";
import { WebSocket } from "ws";
import {
  APP_BUILD_NUMBER,
  APP_PROTOCOL_VERSION,
  getGeneralRoomAlmanacAdvice,
  ROOM_CHRONICLE_SOLO_GRACE_MS,
  type RoomChronicleDay,
} from "@private-voice/shared";
import { SignalingServer } from "../../../packages/signaling/src/server";
import { DailyRoomReportStore } from "../../../packages/signaling/src/daily-room-report-store";
import { roomChronicleAdvice } from "../../../packages/signaling/src/room-chronicle-almanac";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const setReceiveTimeout = setTimeout;
const clearReceiveTimeout = clearTimeout;

function receive(socket: WebSocket, type: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearReceiveTimeout(timer);
      socket.off("message", onMessage);
    };
    const timer = setReceiveTimeout(() => {
      cleanup();
      reject(new Error(`timeout:${type}`));
    }, 4000);
    const onMessage = (data: Buffer) => {
      const value = JSON.parse(data.toString()) as Record<string, unknown>;
      if (value.type === type) {
        cleanup();
        resolve(value);
      }
    };
    socket.on("message", onMessage);
  });
}

test("almanac ignores one-off and single-member games while using repeated room favorites", () => {
  const date = "2026-11-20";
  const games = {
    "2026-11-20": { "求生之路 2": ["a", "b"], 英雄联盟: ["a", "b"] },
    "2026-11-19": { "求生之路 2": ["a"], 英雄联盟: ["a", "c"] },
  };
  const favorite = roomChronicleAdvice(date, [], games);
  assert.equal(favorite.game, "英雄联盟");
  assert.notEqual(roomChronicleAdvice("2026-11-21", [], games).avoid, favorite.avoid);
  assert.deepEqual(
    roomChronicleAdvice(date, [], { [date]: games[date] }),
    getGeneralRoomAlmanacAdvice(date),
  );
  assert.notEqual(
    getGeneralRoomAlmanacAdvice("2026-11-21").avoid,
    getGeneralRoomAlmanacAdvice(date).avoid,
  );
  const hypothetical = {
    date,
    entries: [{ id: "banter", at: 1, text: "万一连输了人会生气怎么办？" }],
  };
  assert.equal(roomChronicleAdvice(date, [hypothetical], games).sourceDate, undefined);
});

test("room membership starts, ends and restarts a chronicle over real signaling", async (t) => {
  const server = new SignalingServer({
    roomName: "自动纪事测试",
    chronicleServices: {
      speechService: {
        isConfigured: () => true,
        transcribe: async () => ({ text: "", modelName: "fixture" }),
      },
      textService: { isConfigured: () => true, execute: async () => '{"text":""}' },
    },
  });
  const sockets: WebSocket[] = [];
  try {
    const port = await server.listen();
    const connect = async () => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`);
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once("open", resolve);
        socket.once("error", reject);
      });
      return socket;
    };
    const first = await connect();
    const firstAck = receive(first, "join_ack");
    first.send(
      JSON.stringify({
        type: "join_channel",
        roomId: "main",
        channelId: "main",
        peerId: "a",
        nickname: "a",
        avatarId: "fox",
        appVersion: "3.4.25",
        protocolVersion: APP_PROTOCOL_VERSION,
        buildNumber: APP_BUILD_NUMBER,
      }),
    );
    await firstAck;
    const second = await connect();
    const state1 = receive(first, "chronicle_state");
    const state2 = receive(second, "chronicle_state");
    const joinSecond = () =>
      second.send(
        JSON.stringify({
          type: "join_channel",
          roomId: "main",
          channelId: "main",
          peerId: "b",
          nickname: "b",
          avatarId: "cat",
          appVersion: "3.4.25",
          protocolVersion: APP_PROTOCOL_VERSION,
          buildNumber: APP_BUILD_NUMBER,
        }),
      );
    joinSecond();
    const [one, two] = await Promise.all([state1, state2]);
    const a = one.state as { sessionId: string; participants: string[] };
    const b = two.state as { sessionId: string; participants: string[] };
    assert.ok(a.sessionId);
    assert.equal(a.sessionId, b.sessionId);
    assert.deepEqual(a.participants, []);

    t.mock.timers.enable({ apis: ["setTimeout"] });
    const leaveSecond = () =>
      second.send(JSON.stringify({ type: "leave_channel", roomId: "main", peerId: "b" }));
    const grace = receive(first, "chronicle_state");
    leaveSecond();
    assert.equal(((await grace).state as typeof a).sessionId, a.sessionId);
    t.mock.timers.tick(ROOM_CHRONICLE_SOLO_GRACE_MS - 1);
    const returned = receive(first, "chronicle_state");
    joinSecond();
    assert.equal(((await returned).state as typeof a).sessionId, a.sessionId);
    t.mock.timers.tick(1);

    const aloneAgain = receive(first, "chronicle_state");
    leaveSecond();
    assert.equal(((await aloneAgain).state as typeof a).sessionId, a.sessionId);
    const stopped = receive(first, "chronicle_state");
    t.mock.timers.tick(ROOM_CHRONICLE_SOLO_GRACE_MS);
    assert.equal((await stopped).state, undefined);
    const restarted = receive(first, "chronicle_state");
    joinSecond();
    assert.notEqual(((await restarted).state as typeof a).sessionId, a.sessionId);
  } finally {
    t.mock.timers.reset();
    sockets.forEach((socket) => socket.terminate());
    await server.close();
  }
});

test("real signaling chronicle controls stay within the joined room", async () => {
  const server = new SignalingServer({
    roomName: "合成纪事测试",
    chronicleServices: {
      speechService: {
        isConfigured: () => true,
        transcribe: async () => ({ text: "合成测试", modelName: "fixture" }),
      },
      textService: { isConfigured: () => true, execute: async () => '{"text":"合成测试纪事"}' },
    },
  });
  const port = await server.listen();
  const sockets: WebSocket[] = [];
  try {
    for (const [roomId, peerId, avatarId] of [
      ["main", "a", "fox"],
      ["side", "b", "cat"],
    ]) {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`);
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once("open", resolve);
        socket.once("error", reject);
      });
      const joined = receive(socket, "join_ack");
      socket.send(
        JSON.stringify({
          type: "join_channel",
          roomId,
          channelId: roomId,
          peerId,
          nickname: peerId,
          avatarId,
          appVersion: "3.4.16",
          protocolVersion: APP_PROTOCOL_VERSION,
          buildNumber: APP_BUILD_NUMBER,
        }),
      );
      await joined;
    }
    const main = sockets[0]!;
    const side = sockets[1]!;
    const started = receive(main, "chronicle_state");
    main.send(
      JSON.stringify({ type: "chronicle_control", roomId: "main", peerId: "a", action: "start" }),
    );
    const state = (await started).state as { sessionId: string; participants: string[] };
    assert.ok(state.sessionId);
    assert.deepEqual(state.participants, ["a"]);
    const read = receive(side, "chronicle_state");
    side.send(
      JSON.stringify({ type: "chronicle_control", roomId: "side", peerId: "b", action: "read" }),
    );
    assert.equal((await read).state, undefined);
    const changed = receive(main, "chronicle_state");
    main.send(
      JSON.stringify({
        type: "chronicle_control",
        roomId: "main",
        peerId: "a",
        action: "participate",
        sessionId: state.sessionId,
        enabled: true,
      }),
    );
    assert.deepEqual(((await changed).state as { participants: string[] }).participants, ["a"]);
  } finally {
    sockets.forEach((socket) => socket.terminate());
    await server.close();
  }
});

test(
  "a fresh join receives only its own persisted day and sees the midnight reset without leaving",
  { timeout: 8_000 },
  async (t) => {
    const before = Date.parse("2026-11-20T23:59:58+08:00");
    const midnight = Date.parse("2026-11-21T00:00:00+08:00");
    t.mock.timers.enable({ apis: ["Date"], now: before });
    const directory = await mkdtemp(path.join(os.tmpdir(), "chronicle-today-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const file = path.join(directory, "reports.json");
    const store = await DailyRoomReportStore.create(file);
    for (let i = 0; i < 33; i++)
      store.publishChronicleRecap(
        "main",
        `main-${i}`,
        `今天的纪事 ${i}`,
        before - 60_000 + i,
        before,
      );
    const yesterday = before - 86_400_000;
    const original = "进图后，大家先等队友。\n\n等人到齐，再一起出发。  就这一段。";
    store.publishChronicleRecap("main", "old", original, yesterday, before);
    for (let i = 0; i < 66; i++)
      store.publishChronicleRecap(
        "main",
        `prior-${i}`,
        "队友报点时语音听不清",
        before - 86_400_000 + i,
        before,
      );
    assert.ok(
      store.publishChronicleRecap("main", "last-day", "第 30 天", before - 29 * 86_400_000, before),
    );
    assert.equal(
      store.publishChronicleRecap("main", "expired", "过期", before - 30 * 86_400_000, before),
      undefined,
    );
    store.publishChronicleRecap("side", "side", "另一个房间", before - 20_000, before);
    await store.flush();
    const server = new SignalingServer({ roomName: "合成测试", dailyRoomReportFile: file });
    const sockets: WebSocket[] = [];
    try {
      const port = await server.listen();
      const join = async (roomId: string, peerId: string, pages: number) => {
        const socket = new WebSocket(`ws://127.0.0.1:${port}`);
        sockets.push(socket);
        await new Promise<void>((resolve, reject) => {
          socket.once("open", resolve);
          socket.once("error", reject);
        });
        const received: Record<string, unknown>[] = [];
        const history = new Promise<void>((resolve) => {
          socket.on("message", (data) => {
            const packet = JSON.parse(data.toString()) as Record<string, unknown>;
            if (packet.type !== "chronicle_history") return;
            received.push(packet);
            if (received.length === pages) resolve();
          });
        });
        const joined = receive(socket, "join_ack");
        socket.send(
          JSON.stringify({
            type: "join_channel",
            roomId,
            channelId: roomId,
            peerId,
            nickname: peerId,
            avatarId: "fox",
            appVersion: "3.4.22",
            protocolVersion: APP_PROTOCOL_VERSION,
            buildNumber: APP_BUILD_NUMBER,
          }),
        );
        const ack = await joined;
        assert.equal(ack.chronicleDay, "2026-11-20");
        assert.equal(ack.chronicleArchiveSupported, true);
        await history;
        return { socket, received };
      };
      const main = await join("main", "viewer", 2);
      assert.equal(main.received[0]?.replace, true);
      assert.equal(main.received[1]?.replace, undefined);
      assert.deepEqual(
        main.received.flatMap((packet) => (packet.entries as { id: string }[]).map(({ id }) => id)),
        Array.from({ length: 33 }, (_, index) => `main-${index}`),
      );
      const side = await join("side", "neighbor", 1);
      assert.deepEqual(
        (side.received[0]?.entries as { id: string }[]).map(({ id }) => id),
        ["side"],
      );
      const sendArchive = (socket: WebSocket, roomId: string, requestId: string, date?: string) =>
        socket.send(
          JSON.stringify({
            type: "chronicle_archive_request",
            roomId,
            peerId: "untrusted-peer",
            requestId,
            date,
          }),
        );
      const list = receive(main.socket, "chronicle_archive");
      sendArchive(main.socket, "main", "list");
      const metadata = await list;
      assert.deepEqual(metadata.dates, [
        { date: "2026-11-20", count: 33 },
        { date: "2026-11-19", count: 67 },
        { date: "2026-10-22", count: 1 },
      ]);
      assert.deepEqual(metadata.advice, {
        good: "开打前试一下麦，问队友能不能听清你说的话",
        avoid: "音乐盖住了你说的话，队友听半句还得猜半句",
        sourceDate: "2026-11-19",
      });
      const prior = new Promise<RoomChronicleDay["entries"]>((resolve) => {
        const entries: RoomChronicleDay["entries"] = [];
        main.socket.on("message", (data) => {
          const packet = JSON.parse(data.toString());
          if (packet.type !== "chronicle_archive" || packet.requestId !== "prior-pack") return;
          entries.push(...packet.day.entries);
          if (packet.complete) resolve(entries);
        });
      });
      sendArchive(main.socket, "main", "prior-pack", "2026-11-19");
      const previousEntries = await prior;
      assert.deepEqual(
        previousEntries.map((entry) => entry.id),
        ["old", ...Array.from({ length: 66 }, (_, i) => `prior-${i}`)],
      );
      assert.deepEqual(previousEntries[0], { id: "old", text: original, at: yesterday });
      const denied = receive(side.socket, "error");
      sendArchive(side.socket, "main", "other-room");
      assert.equal((await denied).code, "room_mismatch");
      const other = receive(side.socket, "chronicle_archive");
      sendArchive(side.socket, "side", "side-list");
      assert.deepEqual((await other).dates, [{ date: "2026-11-20", count: 1 }]);
      const rollover = receive(main.socket, "chronicle_history");
      t.mock.timers.setTime(midnight);
      assert.deepEqual(await rollover, {
        type: "chronicle_history",
        roomId: "main",
        date: "2026-11-21",
        replace: true,
        entries: [],
      });
      const afterRollover = receive(main.socket, "chronicle_archive");
      sendArchive(main.socket, "main", "after-rollover", "2026-10-22");
      assert.deepEqual((await afterRollover).day, { date: "2026-10-22", entries: [] });
    } finally {
      sockets.forEach((socket) => socket.terminate());
      await server.close();
    }
  },
);
