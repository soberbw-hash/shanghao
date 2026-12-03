import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  DailyRoomReportStore,
  sampleChronicles,
} from "../../../packages/signaling/src/daily-room-report-store";
import { DailyRoomCommentaryService } from "../../../packages/signaling/src/daily-room-commentary-service";

const roomA = `room_${"a".repeat(32)}`,
  roomB = `room_${"b".repeat(32)}`;
const recap = (description: string) => ({
  recordingId: "recap",
  description,
  summary: [description],
  highlights: [],
  funnyMoments: [],
  participantNicknames: [],
  keywords: [],
});
const now = Date.parse("2026-10-02T12:00:00+08:00");

test("daily commentary keeps complete paragraphs beyond the old 180 character limit", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-report-paragraphs-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, "reports.json");
  const store = await DailyRoomReportStore.create(destination);
  store.publishRecordingRecap(roomA, "2026-10-01", recap("一起玩游戏"), now);
  const text = `${"大家聊着游戏和生活。".repeat(20)}\n最后约好下次继续。`;
  assert(store.setCommentary(roomA, "2026-10-01", text, now));
  await store.flushWrites();
  const restored = await DailyRoomReportStore.create(destination);
  assert.equal(restored.getHistory(roomA, now)[0]?.commentary, text);
});

test("daily summary prompt uses only the room's uploaded summaries and rejects stale commentary", async () => {
  const store = await DailyRoomReportStore.create();
  store.publishRecordingRecap(roomA, "2026-10-01", recap("房间A约饭"), now);
  store.publishRecordingRecap(roomB, "2026-10-01", recap("房间B秘密"), now);
  const report = store.getHistory(roomA, now)[0]!;
  let prompt = "";
  const commentary = new DailyRoomCommentaryService(Promise.resolve(store), {
    isConfigured: () => true,
    execute: async (request: { prompt: string }) => {
      prompt = request.prompt;
      store.publishRecordingRecap(roomA, "2026-10-01", recap("新上传的内容"), now + 1000);
      return '{"commentary":"这是旧版本的点评\\n不能覆盖新上传的内容"}';
    },
  } as never);
  await commentary.ensure(report);
  assert.ok(prompt.includes("房间A约饭"));
  assert.equal(prompt.includes("房间B秘密"), false);
  assert.equal(store.getHistory(roomA, now)[0]?.commentary, undefined);
});

test("daily summary keeps a single grounded moment and skips model calls for stats-only reports", async () => {
  const store = await DailyRoomReportStore.create();
  const date = "2026-10-01";
  const eventAt = Date.parse(`${date}T20:00:00+08:00`);
  store.recordJoin(roomA, "a", "小明", 1, eventAt);
  let calls = 0;
  const moment = "小明找到了静音开关，队友终于听见指挥。";
  const commentary = new DailyRoomCommentaryService(Promise.resolve(store), {
    isConfigured: () => true,
    execute: async () => {
      calls++;
      return JSON.stringify({ commentary: moment });
    },
  });
  await commentary.ensure(store.getHistory(roomA, now)[0]!);
  assert.equal(calls, 0);
  store.publishChronicleRecap(roomA, "moment", moment, eventAt, now);
  await commentary.ensure(store.getHistory(roomA, now)[0]!);
  assert.equal(store.getHistory(roomA, now)[0]?.commentary, moment);
  await commentary.ensure(store.getHistory(roomA, now)[0]!);
  assert.equal(calls, 1);
});

test("a truncated stored report is rewritten from recorded events after an incomplete response", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-report-cutoff-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, "reports.json");
  const date = "2026-10-01";
  const landing = Date.parse("2026-10-01T21:40:00+08:00");
  const early = "下午一起打游戏。";
  const late = "晚上确认周末继续联机。";
  const original = await DailyRoomReportStore.create(destination);
  original.publishChronicleRecap(roomA, "early", early, landing - 4 * 60 * 60_000, now);
  original.publishChronicleRecap(roomA, "late", late, landing, now);
  assert(original.setCommentary(roomA, date, early, now));
  await original.flushWrites();
  const disk = JSON.parse(await readFile(destination, "utf8"));
  disk.rooms[roomA][date].commentary = early + "\n最后";
  await writeFile(destination, JSON.stringify(disk));
  const store = await DailyRoomReportStore.create(destination);
  const report = store.getHistory(roomA, now)[0]!;
  assert.equal(report.commentary, early + "\n最后");
  assert.equal(store.setCommentary(roomA, date, "晚上确认了一件事。最后", now), false);

  let calls = 0;
  const service = new DailyRoomCommentaryService(Promise.resolve(store), {
    isConfigured: () => true,
    execute: async ({ prompt }) => {
      assert.ok(prompt.includes(late));
      return JSON.stringify({ commentary: ++calls === 1 ? early + "\n最后" : early + "\n" + late });
    },
  });
  await service.ensure(report);
  assert.equal(calls, 2);
  assert.equal(store.getHistory(roomA, now)[0]?.commentary, early + "\n" + late);
  await store.flushWrites();
});

test("waiting for summary persistence keeps live game and room counters running", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-report-write-fixture-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = await DailyRoomReportStore.create(path.join(directory, "reports.json"));
  store.recordJoin(roomA, "person", "朋友", 1, now);
  store.recordGame(roomA, "person", "朋友", "英雄联盟", now);
  store.publishRecordingRecap(roomA, "2026-10-01", recap("一起玩游戏"), now);
  await store.flushWrites();
  store.recordLeave(roomA, "person", "朋友", 0, now + 600_000);
  const report = store.getHistory(roomA, now + 86_400_000)[0]!;
  assert.equal(report.activeDurationMs, 600_000);
  assert.equal(report.gameActivities?.[0]?.durationMs, 600_000);
  await store.flushWrites();
  const restored = await DailyRoomReportStore.create(path.join(directory, "reports.json"));
  assert.equal(restored.getHistory(roomA, now)[0]?.recordingRecaps?.[0]?.description, "一起玩游戏");
});

test("real disk failures reject durable upload confirmation", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shanghao-report-failure-fixture-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, "reports.json");
  await mkdir(destination);
  const store = await DailyRoomReportStore.create(destination);
  store.publishRecordingRecap(roomA, "2026-10-01", recap("不能假称已保存"), now);
  await assert.rejects(store.flushWrites(), /storage_failed/);
});

test("a dense last game cannot displace both the morning wait and evening outcome", () => {
  const at = (minute: number) => new Date(now + minute * 60000).toISOString();
  const entries = [
    { createdAt: at(0), text: "集合等人" },
    { createdAt: at(120), text: "仍在等待" },
    ...Array.from({ length: 180 }, (_, i) => ({ createdAt: at(300 + i / 6), text: "对局报点" })),
    { createdAt: at(420), text: "散场" },
  ];
  const sample = sampleChronicles(sampleChronicles(entries.reverse(), 60), 24);
  assert.equal(sample[0]?.text, "集合等人");
  assert.ok(sample.some((e) => e.text === "仍在等待"));
  assert.equal(sample.at(-1)?.text, "散场");
});
