import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { DailyRoomReportStore } from "../../../packages/signaling/src/daily-room-report-store";

import { DailyRoomCommentaryService } from "../../../packages/signaling/src/daily-room-commentary-service";
import { buildChronicleTimeline } from "../src/renderer/src/features/room/roomChronicleTimeline";

const at = (value: string): number => Date.parse(`${value}+08:00`);

test("only identical match evidence groups players, even when they enter the room much later", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-match-report-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "daily.json");
  const store = await DailyRoomReportStore.create(file);
  const startedAt = at("2026-11-28T20:11:00");
  const session = { source: "league", phase: "in-game", mode: "大乱斗", startedAt } as const;
  const same = "a".repeat(64);
  store.recordLeagueMatch("main", "first", "甲", session, same, startedAt + 30_000);
  store.recordLeagueMatch("main", "late", "乙", session, same, startedAt + 3_600_000);
  store.recordLeagueMatch("main", "late", "乙", session, same, startedAt + 3_660_000);
  store.recordLeagueMatch("main", "other", "丙", session, "b".repeat(64), startedAt + 30_000);
  store.recordLeagueMatch("main", "one-clock", "丁", session, undefined, startedAt + 30_000);
  store.recordLeagueMatch("main", "other-clock", "戊", session, undefined, startedAt + 30_000);
  store.recordLeagueMatch(
    "main",
    "waiting",
    "己",
    { ...session, phase: "loading" },
    same,
    startedAt + 30_000,
  );
  store.recordLeagueMatch("side", "outside", "庚", session, same, startedAt + 30_000);
  const nextMorning = at("2026-11-29T07:00:00");
  await store.flush();
  const restored = await DailyRoomReportStore.create(file);
  const rows = restored.getHistory("main", nextMorning)[0]?.gameMatches ?? [];
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.filter((match) => match.sameMatch).map((match) => match.participantNicknames),
    [["甲", "乙"]],
  );
  assert.equal(
    rows.every((match) => match.startedAt === startedAt),
    true,
  );
  assert.equal(JSON.stringify(rows).includes(same), false);
  assert.deepEqual(restored.getRecentGameMatches("main", nextMorning), rows);
  assert.equal(restored.getHistory("side", nextMorning)[0]?.gameMatches?.[0]?.sameMatch, false);
  const prompts: string[] = [];
  const commentary = new DailyRoomCommentaryService(Promise.resolve(restored), {
    isConfigured: () => true,
    execute: async (request) => {
      prompts.push(request.prompt);
      return '{"commentary":"甲和乙晚上开了一局大乱斗。"}';
    },
  });
  await commentary.ensure(restored.getHistory("main", nextMorning)[0]!);
  await restored.flush();
  assert.equal(prompts.length, 1);
  assert.match(prompts[0]!, /"startedAt":"2026-11-28 20:11".*"sameMatch":true/);
  assert.equal(prompts[0]!.includes(same), false);
});

test("legacy chronicle recaps remain readable after migrating and compacting the room store", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-chronicle-migration-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "daily.json");
  const date = "2026-11-20";
  const current = at("2026-11-21T09:00:00");
  const createdAt = new Date(at("2026-11-20T03:00:00")).toISOString();
  const chronicleRecaps = Array.from({ length: 70 }, (_, i) => ({
    id: `saved-${i}`,
    createdAt,
    text: `旧版纪事 ${i}`,
  }));
  await writeFile(
    file,
    JSON.stringify({
      version: 3,
      rooms: { main: { [date]: { hadActivity: true, chronicleRecaps } } },
    }),
  );
  const migrated = await DailyRoomReportStore.create(file);
  migrated.compactChronicleHistory(current);
  await migrated.flush();
  const reopened = await DailyRoomReportStore.create(file);
  assert.equal(reopened.getChronicleDay("main", current, date).entries.length, 70);
  assert.equal(reopened.getHistory("main", current)[0]?.chronicleRecaps?.length, 60);
  assert.deepEqual(reopened.getChronicleDates("side", current), []);
});

test("Chronicle places confirmed personal outcomes on the correct side of the 04:30 boundary", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-chronicle-match-end-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "daily.json");
  const store = await DailyRoomReportStore.create(file);
  const startedAt = at("2026-11-28T04:10:00");
  const endedAt = at("2026-11-28T04:42:00");
  const session = { source: "league", phase: "in-game", mode: "大乱斗", startedAt } as const;
  const key = "a".repeat(64);
  store.recordLeagueMatch("main", "a", "甲", session, key, startedAt + 5000);
  store.recordLeagueMatch("main", "b", "乙", session, key, startedAt + 5000);
  store.recordLeagueMatch("main", "c", "丙", session, key, startedAt + 5000);
  for (const [id, name, outcome] of [
    ["a", "甲", "win"],
    ["b", "乙", "loss"],
  ] as const) {
    assert.equal(
      store.recordLeagueMatch(
        "main",
        id,
        name,
        { ...session, phase: "post-game" },
        key,
        endedAt + 5000,
        { outcome, endedAt },
      ),
      true,
    );
  }
  assert.equal(
    store.recordLeagueMatch(
      "main",
      "c",
      "丙",
      { ...session, phase: "post-game" },
      key,
      endedAt + 5000,
      { outcome: "win", endedAt: endedAt + 60_000 },
    ),
    false,
  );
  await store.flush();
  const restored = await DailyRoomReportStore.create(file);
  assert.deepEqual(restored.getChronicleDates("main", endedAt), [
    { date: "2026-11-28", count: 0 },
    { date: "2026-11-27", count: 0 },
  ]);
  const previous = restored.getChronicleDay("main", endedAt, "2026-11-27");
  const today = restored.getChronicleDay("main", endedAt);
  assert.deepEqual(
    buildChronicleTimeline([], previous.gameMatches ?? [], new Map(), previous.date).map(
      (row) => row.at,
    ),
    [startedAt],
  );
  const timeline = buildChronicleTimeline([], today.gameMatches ?? [], new Map(), today.date);
  assert.equal(timeline.length, 2);
  assert.ok(timeline.every((row) => row.at === endedAt));
  assert.match(timeline[0]!.text, /^甲 赢下/);
  assert.match(timeline[1]!.text, /^乙 输掉/);
  assert.deepEqual(restored.getChronicleDates("side", endedAt), []);
});

test("the room game library survives daily pruning, midnight, and a server restart", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-game-library-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "daily.json");
  const store = await DailyRoomReportStore.create(file);
  store.recordGame("main", "alice", "甲", "英雄联盟", at("2026-08-01T23:59:00"));
  store.recordGame("main", "alice", "甲", undefined, at("2026-08-02T00:05:00"));
  store.recordGame("side", "bob", "乙", "泰拉瑞亚", at("2026-08-02T19:00:00"));
  store.recordGame("side", "bob", "乙", undefined, at("2026-08-02T19:01:00"));
  store.recordGame("main", "alice", "甲", "CS2", at("2026-09-10T19:00:00"));
  store.recordGame("main", "alice", "甲", undefined, at("2026-09-10T19:01:00"));
  await store.flush();

  const loaded = await DailyRoomReportStore.create(file);
  const now = at("2026-09-11T12:00:00");
  assert.deepEqual(
    loaded.getHistory("main", now).flatMap(({ games }) => games.map(({ name }) => name)),
    ["CS2"],
  );
  assert.deepEqual(loaded.getGameLibrary("main", "", now).games, [
    { name: "CS2", firstPlayedDate: "2026-09-10", lastPlayedDate: "2026-09-10" },
    { name: "英雄联盟", firstPlayedDate: "2026-08-01", lastPlayedDate: "2026-08-01" },
  ]);
  assert.deepEqual(
    loaded.getGameLibrary("side", "", now).games.map(({ name }) => name),
    ["泰拉瑞亚"],
  );
});

test("library cursors preserve every title when game names include non-ASCII characters", async () => {
  const store = await DailyRoomReportStore.create();
  const now = at("2026-08-10T20:00:00");
  for (let i = 0; i < 258; i++) {
    store.recordGame("main", `peer-${i}`, "甲", `测试游戏 ${String(i).padStart(3, "0")}`, now);
  }
  const first = store.getGameLibrary("main", "", now);
  assert.equal(first.games.length, 256);
  assert.equal(first.nextAfter, "测试游戏 255");
  const second = store.getGameLibrary("main", first.nextAfter!, now);
  assert.deepEqual(
    second.games.map(({ name }) => name),
    ["测试游戏 256", "测试游戏 257"],
  );
  assert.equal(second.nextAfter, undefined);
});

test("special game names remain own data across persistence and reload", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-daily-games-"));
  const filePath = path.join(directory, "daily.json");
  try {
    const store = await DailyRoomReportStore.create(filePath);
    const now = at("2026-08-10T20:00:00");
    store.recordJoin("main", "peer-a", "甲", 1, now);
    store.recordJoin("main", "peer-b", "乙", 2, now + 1);
    store.recordGame("main", "peer-a", "甲", "__proto__", now);
    store.recordGame("main", "peer-b", "乙", "constructor", now + 1);
    store.recordLeave("main", "peer-a", "甲", 1, now + 2_000);
    store.recordLeave("main", "peer-b", "乙", 0, now + 3_000);
    await store.flush();
    const saved = JSON.parse(await readFile(filePath, "utf8"));
    assert.deepEqual(saved.gameParticipants.main["2026-08-10"]["__proto__"], ["peer-a"]);
    assert.deepEqual(saved.gameParticipants.main["2026-08-10"].constructor, ["peer-b"]);
    const reloaded = await DailyRoomReportStore.create(filePath);
    const report = reloaded.getHistory("main", at("2026-08-11T12:00:00"))[0];
    assert.deepEqual(
      new Set(report?.games.map((game) => game.name)),
      new Set(["__proto__", "constructor"]),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("special participant IDs remain ordinary data across a save and reload", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-daily-identities-"));
  const filePath = path.join(directory, "daily.json");
  try {
    const store = await DailyRoomReportStore.create(filePath);
    const now = at("2026-08-10T20:00:00");
    store.recordJoin("main", "__proto__", "甲", 1, now);
    store.recordJoin("main", "constructor", "乙", 2, now + 1000);
    store.recordLeave("main", "__proto__", "甲", 1, now + 2000);
    store.recordLeave("main", "constructor", "乙", 0, now + 3000);
    await store.flush();
    const reloaded = await DailyRoomReportStore.create(filePath);
    const report = reloaded.getHistory("main", at("2026-08-11T12:00:00"))[0];
    assert.deepEqual(new Set(report?.participantNicknames), new Set(["甲", "乙"]));
    assert.equal(Object.hasOwn(Object.prototype, "甲"), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("daily room reports retain activity from the last 14 complete days without fake empty days", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-daily-room-"));
  const filePath = path.join(directory, "daily-room.json");
  try {
    const store = await DailyRoomReportStore.create(filePath);
    store.recordJoin("main", "peer-a", "小明", 1, at("2026-08-10T20:00:00"));
    store.recordMessage("main", at("2026-08-10T20:10:00"));
    store.recordGame("main", "peer-a", "小明", "英雄联盟", at("2026-08-10T20:12:00"));
    store.recordScreenShare("main", "peer-a", true, at("2026-08-10T20:15:00"));
    store.recordLeave("main", "peer-a", "小明", 0, at("2026-08-10T21:00:00"));
    store.recordJoin("side", "peer-b", "小红", 1, at("2026-08-10T22:00:00"));
    store.recordLeave("side", "peer-b", "小红", 0, at("2026-08-10T22:20:00"));
    await store.flush();

    const reloaded = await DailyRoomReportStore.create(filePath);
    const main = reloaded.getHistory("main", at("2026-08-11T12:00:00"));
    const side = reloaded.getHistory("side", at("2026-08-11T12:00:00"));
    assert.equal(main.length, 1);
    assert.equal(main[0]?.date, "2026-08-10");
    assert.equal(main[0]?.participantCount, 1);
    assert.deepEqual(main[0]?.participantNicknames, ["小明"]);
    assert.equal(main[0]?.messageCount, 1);
    assert.equal(main[0]?.screenShareCount, 1);
    assert.equal(main[0]?.screenShareDurationMs, 45 * 60 * 1_000);
    assert.deepEqual(main[0]?.games, [{ name: "英雄联盟", participantCount: 1 }]);
    assert.deepEqual(main[0]?.gameActivities, [
      { nickname: "小明", gameName: "英雄联盟", durationMs: 48 * 60 * 1_000 },
    ]);
    assert.deepEqual(main[0]?.participants, [
      {
        identityId: "peer-a",
        nickname: "小明",
        presenceDurationMs: 60 * 60 * 1_000,
        joinSessions: 1,
        gameDurationMs: 48 * 60 * 1_000,
        messageCount: 0,
        screenShareCount: 1,
        screenShareDurationMs: 45 * 60 * 1_000,
        firstSeenAt: "2026-08-10T12:00:00.000Z",
        lastExitAt: "2026-08-10T13:00:00.000Z",
      },
    ]);
    assert.equal(side[0]?.participantNicknames[0], "小红");
    assert.equal(side.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("screen sharing and reconnect-style duplicate joins are counted once", async () => {
  const store = await DailyRoomReportStore.create();
  const now = at("2026-08-10T20:00:00");
  store.recordJoin("main", "peer-a", "小明", 1, now);
  store.recordJoin("main", "peer-a", "小明", 1, now + 1_000);
  store.recordScreenShare("main", "peer-a", true, now + 2_000);
  store.recordScreenShare("main", "peer-a", true, now + 3_000);
  store.recordLeave("main", "peer-a", "小明", 0, now + 10_000);
  const report = store.getHistory("main", at("2026-08-11T12:00:00"))[0];
  assert.equal(report?.participantCount, 1);
  assert.equal(report?.screenShareCount, 1);
  assert.equal(report?.participants?.[0]?.joinSessions, 1);
});

test("daily report deduplicates the same visible nickname and persists one shared commentary", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-daily-commentary-"));
  const filePath = path.join(directory, "daily-room.json");
  try {
    const store = await DailyRoomReportStore.create(filePath);
    const now = at("2026-08-10T20:00:00");
    store.recordJoin("main", "legacy-peer-a", "Sober", 1, now);
    store.recordLeave("main", "legacy-peer-a", "Sober", 0, now + 1_000);
    store.recordJoin("main", "profile-a", " sober ", 1, now + 2_000);
    store.recordLeave("main", "profile-a", "sober", 0, now + 3_000);
    assert.equal(
      store.setCommentary(
        "main",
        "2026-08-10",
        " 昨天房间很安静，Sober 一个人也把气氛坐出了包场感。 \n 但好歹人还在，房间没有彻底长草。 ",
      ),
      true,
    );
    assert.equal(store.setCommentary("main", "2026-08-10", "不能覆盖"), false);
    await store.flush();

    const report = (await DailyRoomReportStore.create(filePath)).getHistory(
      "main",
      at("2026-08-11T12:00:00"),
    )[0];
    assert.equal(report?.participantCount, 1);
    assert.deepEqual(report?.participantNicknames, ["Sober"]);
    assert.equal(
      report?.commentary,
      "昨天房间很安静，Sober 一个人也把气氛坐出了包场感。\n但好歹人还在，房间没有彻底长草。",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("room presence continues through midnight and splits at 04:30 Shanghai time", async () => {
  const store = await DailyRoomReportStore.create();
  store.recordJoin("main", "profile-a", "小明", 1, at("2026-08-10T23:00:00"));
  assert.equal(store.getHistory("main", at("2026-08-11T04:29:59")).length, 0);
  const atCutoff = store.getHistory("main", at("2026-08-11T04:30:00"));
  assert.equal(atCutoff[0]?.date, "2026-08-10");
  assert.equal(atCutoff[0]?.activeDurationMs, 5.5 * 60 * 60 * 1_000);
  store.recordLeave("main", "profile-a", "小明", 0, at("2026-08-11T06:30:00"));
  const history = store.getHistory("main", at("2026-08-12T12:00:00"));
  const secondDay = history.find((report) => report.date === "2026-08-11");
  const firstDay = history.find((report) => report.date === "2026-08-10");
  assert.equal(firstDay?.activeDurationMs, 5.5 * 60 * 60 * 1_000);
  assert.equal(secondDay?.activeDurationMs, 2 * 60 * 60 * 1_000);
  assert.equal(firstDay?.participantCount, 1);
  assert.equal(secondDay?.participantCount, 1);
  assert.equal(firstDay?.lastExit, undefined);
  assert.equal(secondDay?.lastExit?.nickname, "小明");
});

test("stable profile identity deduplicates nickname changes and game players across restart", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-daily-identity-"));
  const filePath = path.join(directory, "daily-room.json");
  try {
    const store = await DailyRoomReportStore.create(filePath);
    const now = at("2026-08-10T20:00:00");
    store.recordJoin("main", "profile-a", "旧昵称", 1, now);
    store.recordJoin("main", "profile-a", "新昵称", 1, now + 1_000);
    store.recordGame("main", "profile-a", "新昵称", "英雄联盟", now + 2_000);
    store.recordLeave("main", "profile-a", "新昵称", 0, now + 3_000);
    await store.flush();

    const reloaded = await DailyRoomReportStore.create(filePath);
    reloaded.recordGame("main", "profile-a", "新昵称", "英雄联盟", now + 4_000);
    reloaded.recordGame("main", "profile-a", "新昵称", undefined, now + 5_000);
    const report = reloaded.getHistory("main", at("2026-08-11T12:00:00"))[0];
    assert.equal(report?.participantCount, 1);
    assert.deepEqual(report?.participantNicknames, ["新昵称"]);
    assert.deepEqual(report?.games, [{ name: "英雄联盟", participantCount: 1 }]);
    await reloaded.flush();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("game activity uses the same 04:30 boundary as room presence", async () => {
  const store = await DailyRoomReportStore.create();
  store.recordJoin("main", "profile-gramps", "gramps", 1, at("2026-08-10T22:30:00"));
  store.recordGame("main", "profile-gramps", "gramps", "三角洲行动", at("2026-08-10T23:00:00"));
  store.recordGame("main", "profile-gramps", "gramps", "英雄联盟", at("2026-08-11T05:30:00"));
  store.recordGame("main", "profile-gramps", "gramps", undefined, at("2026-08-11T06:00:00"));
  store.recordLeave("main", "profile-gramps", "gramps", 0, at("2026-08-11T06:01:00"));

  const history = store.getHistory("main", at("2026-08-12T12:00:00"));
  const august10 = history.find((report) => report.date === "2026-08-10");
  const august11 = history.find((report) => report.date === "2026-08-11");
  assert.deepEqual(august10?.gameActivities, [
    { nickname: "gramps", gameName: "三角洲行动", durationMs: 5.5 * 60 * 60 * 1_000 },
  ]);
  assert.deepEqual(august11?.gameActivities, [
    { nickname: "gramps", gameName: "三角洲行动", durationMs: 60 * 60 * 1_000 },
    { nickname: "gramps", gameName: "英雄联盟", durationMs: 30 * 60 * 1_000 },
  ]);
});

test("recording recaps exist only after explicit publish and replace the same recording", async () => {
  const store = await DailyRoomReportStore.create();
  const now = at("2026-08-11T12:00:00");
  assert.equal(store.getHistory("main", now)[0], undefined);
  const first = store.publishRecordingRecap(
    "main",
    "2026-08-10",
    {
      recordingId: "recording-1",
      description: "前半场认真打，后半场开始互相甩锅。",
      summary: ["小明连续送了两波，被大家抓住调侃。"],
      highlights: [],
      funnyMoments: [
        {
          title: "甩锅现场",
          description: "三个人同时说不是自己的问题。",
          startMs: 3_000,
          endMs: 8_000,
        },
      ],
      participantNicknames: ["小明", "小红"],
      keywords: ["英雄联盟", "甩锅"],
    },
    now,
  );
  assert.ok(first);
  const second = store.publishRecordingRecap(
    "main",
    "2026-08-10",
    {
      recordingId: "recording-1",
      description: "更新后的本地整理。",
      summary: [],
      highlights: [],
      funnyMoments: [],
      participantNicknames: ["小明"],
      keywords: [],
    },
    now + 1_000,
  );
  assert.ok(second);
  const report = store.getHistory("main", now + 2_000)[0];
  assert.equal(report?.recordingRecaps?.length, 1);
  assert.equal(report?.recordingRecaps?.[0]?.description, "更新后的本地整理。");
  assert.equal(report?.commentary, undefined);
});

test("two readers receive the same updated daily overview after one generation", async () => {
  const store = await DailyRoomReportStore.create();
  store.publishChronicleRecap(
    "main",
    "yesterday",
    "大家先等队友，后来开了一局。",
    Date.now() - 86_400_000,
  );
  let finish!: (result: string) => void;
  let calls = 0;
  const service = new DailyRoomCommentaryService(Promise.resolve(store), {
    isConfigured: () => true,
    execute: async () => {
      calls++;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    },
  });
  const seen: string[] = [];
  const published = new Promise<void>((resolve) => {
    const update = (reports: ReturnType<typeof store.getHistory>) => {
      seen.push(reports[0]!.commentary!);
      if (seen.length === 2) resolve();
    };
    void Promise.all([service.getReports("main", update), service.getReports("main", update)]).then(
      (initial) => {
        assert.equal(calls, 1);
        assert.ok(initial.every((reports) => !reports[0]?.commentary));
        finish(JSON.stringify({ commentary: "大家先等队友，随后一起开了一局。" }));
      },
    );
  });
  await published;
  assert.deepEqual(seen, Array(2).fill("大家先等队友，随后一起开了一局。"));
});
