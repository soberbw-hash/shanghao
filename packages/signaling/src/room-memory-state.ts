import { createHash } from "node:crypto";
import {
  isRoomMemorySnapshot,
  MAX_DAILY_CHRONICLE_ENTRIES,
  ROOM_CHRONICLE_RETENTION_DAYS,
  type RoomMemorySnapshot,
} from "@private-voice/shared";

export interface StoredMemory extends RoomMemorySnapshot {
  rejected: string[];
  sources: string[];
  chronicleOffsets?: Record<string, number>;
}
export interface RoomMemorySource {
  id: string;
  title: string;
  text: string;
  chronicle?: { date: string; nextOffset: number };
}
export interface MemoryData {
  version: 1;
  rooms: StoredMemory[];
}

export class RoomMemoryError extends Error {}
export const ROOM_MEMORY_SOURCE_LIMIT = 12_000;
export function invalidRoomMemory(): never {
  throw new RoomMemoryError("room_memory_invalid");
}
const isChronicleDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date);
const isNextOffset = (offset: number) =>
  Number.isSafeInteger(offset) && offset > 0 && offset <= MAX_DAILY_CHRONICLE_ENTRIES;
const isHash = (id: unknown) => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
const isHashList = (value: unknown) =>
  Array.isArray(value) && value.length <= 256 && value.every(isHash);

export const freshRoomMemory = (roomId: string): StoredMemory => ({
  roomId,
  revision: 0,
  manualText: "",
  autoEnabled: true,
  entries: [],
  rejected: [],
  sources: [],
});

export const validateRoomMemoryData = (value: unknown): MemoryData => {
  const data = value as MemoryData;
  if (!data || data.version !== 1 || !Array.isArray(data.rooms) || data.rooms.length > 10_000)
    invalidRoomMemory();
  const ids = new Set<string>();
  for (const memory of data.rooms) {
    if (
      !isRoomMemorySnapshot(memory) ||
      ids.has(memory.roomId) ||
      !isHashList(memory.rejected) ||
      !isHashList(memory.sources)
    )
      invalidRoomMemory();
    const offsets = memory.chronicleOffsets;
    if (
      offsets !== undefined &&
      (!offsets ||
        typeof offsets !== "object" ||
        Array.isArray(offsets) ||
        Object.keys(offsets).length > ROOM_CHRONICLE_RETENTION_DAYS ||
        !Object.entries(offsets).every(
          ([date, next]) => isChronicleDate(date) && isNextOffset(next),
        ))
    )
      invalidRoomMemory();
    ids.add(memory.roomId);
  }
  return data;
};

export const isRoomMemorySource = (source: RoomMemorySource): boolean =>
  !!source &&
  typeof source.id === "string" &&
  source.id.length <= 128 &&
  typeof source.title === "string" &&
  source.title.length <= 120 &&
  typeof source.text === "string" &&
  source.text.length <= ROOM_MEMORY_SOURCE_LIMIT &&
  (!source.chronicle ||
    (isChronicleDate(source.chronicle.date) && isNextOffset(source.chronicle.nextOffset)));

export const fingerprint = (value: string) =>
  createHash("sha256").update(value.trim().toLowerCase().replace(/\s+/g, " ")).digest("hex");
const sourceKey = ({ id, text }: RoomMemorySource) => fingerprint(`${id}|${text}`);
export const hasProcessedSource = (memory: StoredMemory, source: RoomMemorySource): boolean =>
  source.chronicle
    ? (memory.chronicleOffsets?.[source.chronicle.date] ?? 0) >= source.chronicle.nextOffset
    : memory.sources.includes(sourceKey(source));

export function markSourceProcessed(memory: StoredMemory, source: RoomMemorySource): void {
  if (!source.chronicle) {
    memory.sources = [...memory.sources, sourceKey(source)].slice(-256);
    return;
  }
  const { date, nextOffset } = source.chronicle;
  const days = (memory.chronicleOffsets ??= {});
  days[date] = nextOffset;
  for (const expired of Object.keys(days).sort().reverse().slice(ROOM_CHRONICLE_RETENTION_DAYS))
    delete days[expired];
}
