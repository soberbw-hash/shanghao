import {
  getRoomChronicleDate,
  isPrivateRoomId,
  ROOM_MEMORY_ENTRY_LIMIT,
} from "@private-voice/shared";
import type { DailyRoomReportStore } from "./daily-room-report-store";
import { PrivateRoomError, type PrivateRoomDirectory } from "./private-room-directory";
import type { RoomMemoryJobInput, RoomMemoryJobs } from "./room-memory-jobs";
import { ROOM_MEMORY_SOURCE_LIMIT, type RoomMemorySource } from "./room-memory-state";
import type { RoomMemoryStore } from "./room-memory-store";

type ChronicleJob = Extract<RoomMemoryJobInput, { type: "chronicle_memory" }>;

export function readChronicleMemorySource(
  archive: DailyRoomReportStore,
  { roomId, date, offset }: ChronicleJob,
): RoomMemorySource | undefined {
  const { entries } = archive.getChronicleDay(roomId, Date.now(), date);
  let text = "";
  let nextOffset = offset;
  for (; nextOffset < entries.length; nextOffset++) {
    const entry = entries[nextOffset]!.text;
    if (text && text.length + entry.length + 1 > ROOM_MEMORY_SOURCE_LIMIT) break;
    text = text ? `${text}\n${entry}` : entry;
  }
  return text
    ? {
        chronicle: { date, nextOffset },
        id: `chronicle:${date}:${offset}`,
        title: `${date} · 房间纪事`,
        text,
      }
    : undefined;
}

const CHRONICLE_SCAN_INTERVAL_MS = 5 * 60_000;

export function scheduleChronicleMemories(
  reports: Promise<DailyRoomReportStore>,
  memoryStore: Promise<RoomMemoryStore>,
  roomDirectory: Promise<PrivateRoomDirectory>,
  jobs: RoomMemoryJobs,
  isConfigured: () => boolean,
): () => void {
  let stopped = false;
  let scanning = false;
  const scan = async () => {
    if (stopped || scanning || !isConfigured()) return;
    scanning = true;
    try {
      const [archive, store, directory] = await Promise.all([reports, memoryStore, roomDirectory]);
      const now = Date.now();
      // Let the previous day's final in-flight transcription finish before reading it.
      const currentDay = getRoomChronicleDate(now - 2 * 60_000);
      for (const roomId of archive.getChronicleRoomIds()) {
        if (stopped) return;
        if (!isPrivateRoomId(roomId)) continue;
        const memory = store.get(roomId);
        if (!memory.autoEnabled || memory.entries.length >= ROOM_MEMORY_ENTRY_LIMIT) continue;
        try {
          directory.get(roomId);
        } catch (error) {
          if (error instanceof PrivateRoomError && error.code === "room_not_found") continue;
          throw error;
        }
        for (const { date, count } of archive.getChronicleDates(roomId, now)) {
          if (date >= currentDay) continue;
          const offset = store.chronicleOffset(roomId, date);
          if (offset >= count) continue;
          if (!(await jobs.enqueue({ type: "chronicle_memory", roomId, date, offset }))) return;
          break;
        }
      }
    } finally {
      scanning = false;
    }
  };
  const tick = () => void scan().catch(() => undefined);
  const timer = setInterval(tick, CHRONICLE_SCAN_INTERVAL_MS);
  timer.unref();
  tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
