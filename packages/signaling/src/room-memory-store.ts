import { stat } from "node:fs/promises";
import {
  isPrivateRoomId,
  ROOM_MEMORY_ENTRY_LIMIT,
  ROOM_MEMORY_FACT_LIMIT,
  ROOM_MEMORY_TEXT_LIMIT,
  isOptionalRoomMemoryText,
  roomAutomaticMemoryText,
  type RoomMemorySnapshot,
  type SaveRoomMemoryRequest,
} from "@private-voice/shared";
import { VersionedJsonStore } from "./versioned-json-store";
import {
  appendAutomaticMemoryFact,
  publicRoomMemory as publicMemory,
  saveAutomaticMemoryDocument,
} from "./room-memory-document";
import {
  fingerprint,
  freshRoomMemory as fresh,
  hasProcessedSource,
  invalidRoomMemory as invalid,
  isRoomMemorySource,
  markSourceProcessed,
  RoomMemoryError,
  validateRoomMemoryData,
  type MemoryData,
  type RoomMemorySource,
  type StoredMemory,
} from "./room-memory-state";

export { RoomMemoryError } from "./room-memory-state";
const MAX_MEMORY_BYTES = 16 * 1024 * 1024;
/** Atomic per-room revisions; no automatic operation overwrites human text or corrections. */
export class RoomMemoryStore {
  private readonly memories: Map<string, StoredMemory>;
  private constructor(private readonly store: VersionedJsonStore<MemoryData>) {
    this.memories = new Map(store.snapshot().rooms.map((memory) => [memory.roomId, memory]));
  }
  static async open(file?: string) {
    if (file) {
      try {
        if ((await stat(file)).size > MAX_MEMORY_BYTES)
          throw new RoomMemoryError("room_memory_full");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    return new RoomMemoryStore(
      await VersionedJsonStore.open(file, { version: 1, rooms: [] }, validateRoomMemoryData),
    );
  }
  get(roomId: string): RoomMemorySnapshot {
    if (!isPrivateRoomId(roomId)) invalid();
    return publicMemory(this.memories.get(roomId) ?? fresh(roomId));
  }
  save(request: SaveRoomMemoryRequest): Promise<RoomMemorySnapshot> {
    if (
      !request ||
      !isPrivateRoomId(request.roomId) ||
      !Number.isSafeInteger(request.revision) ||
      request.revision < 0 ||
      typeof request.manualText !== "string" ||
      request.manualText.length > ROOM_MEMORY_TEXT_LIMIT ||
      typeof request.autoEnabled !== "boolean" ||
      !isOptionalRoomMemoryText(request.automaticText) ||
      !Array.isArray(request.entries) ||
      request.entries.length > ROOM_MEMORY_ENTRY_LIMIT ||
      new Set(request.entries.map((entry) => entry?.id)).size !== request.entries.length
    )
      invalid();
    return this.store
      .transact((data) => {
        const memory = this.obtain(data, request.roomId);
        if (memory.revision !== request.revision) throw new RoomMemoryError("room_memory_conflict");
        let entries = request.entries.map((edit) => {
          const saved = memory.entries.find((entry) => entry.id === edit?.id);
          if (
            !saved ||
            typeof edit.text !== "string" ||
            !edit.text.trim() ||
            edit.text.length > ROOM_MEMORY_FACT_LIMIT
          )
            invalid();
          return {
            ...saved,
            text: edit.text.trim(),
            updatedAt: saved.text === edit.text.trim() ? saved.updatedAt : new Date().toISOString(),
          };
        });
        entries = saveAutomaticMemoryDocument(memory, request, entries);
        const removed = memory.entries
          .filter((entry) => !entries.some((saved) => entry.id === saved.id))
          .map((entry) => entry.id);
        memory.rejected = [...new Set([...memory.rejected, ...removed])].slice(-256);
        memory.entries = entries;
        memory.manualText = request.manualText.trim();
        memory.autoEnabled = request.autoEnabled;
        memory.revision++;
        return this.commitResult(data, memory);
      })
      .then((memory) => {
        this.memories.set(memory.roomId, memory);
        return publicMemory(memory);
      });
  }
  async add(
    roomId: string,
    revision: number,
    source: RoomMemorySource,
    facts: unknown,
  ): Promise<void> {
    if (!isPrivateRoomId(roomId) || !Array.isArray(facts) || !isRoomMemorySource(source)) invalid();
    const committed = await this.store.transact((data) => {
      const memory = this.obtain(data, roomId);
      if (!memory.autoEnabled || memory.revision !== revision || hasProcessedSource(memory, source))
        return this.commitResult(data, memory);
      const countBefore = memory.entries.length;
      const knownText = new Set(
        [memory.manualText, roomAutomaticMemoryText(memory)]
          .flatMap((text) => text.split(/[。；;！？!?\r\n]+/u))
          .map(fingerprint),
      );
      for (const value of facts.slice(0, 8)) {
        const fact = value as { text?: unknown; quote?: unknown };
        if (
          !fact ||
          typeof fact.text !== "string" ||
          !fact.text.trim() ||
          fact.text.length > ROOM_MEMORY_FACT_LIMIT ||
          typeof fact.quote !== "string" ||
          fact.quote.trim().length < 4 ||
          fact.quote.length > 300 ||
          !source.text.includes(fact.quote.trim())
        )
          continue;
        const id = fingerprint(fact.text);
        const sentence = fingerprint(fact.text.replace(/[。；;！？!?\s]+$/u, ""));
        if (
          memory.entries.length >= ROOM_MEMORY_ENTRY_LIMIT ||
          memory.rejected.includes(id) ||
          memory.entries.some((entry) => entry.id === id) ||
          knownText.has(sentence)
        )
          continue;
        if (!appendAutomaticMemoryFact(memory, fact.text)) continue;
        knownText.add(sentence);
        memory.entries.push({
          id,
          text: fact.text.trim(),
          quote: fact.quote.trim(),
          sourceId: source.id.slice(0, 128),
          sourceTitle: source.title.slice(0, 120),
          updatedAt: new Date().toISOString(),
        });
      }
      markSourceProcessed(memory, source);
      if (memory.entries.length !== countBefore) memory.revision++;
      return this.commitResult(data, memory);
    });
    this.memories.set(roomId, committed);
  }
  hasSource(roomId: string, source: RoomMemorySource): boolean {
    const memory = this.memories.get(roomId);
    return !!memory && hasProcessedSource(memory, source);
  }
  chronicleOffset(roomId: string, date: string): number {
    return this.memories.get(roomId)?.chronicleOffsets?.[date] ?? 0;
  }
  flush() {
    return this.store.flush();
  }
  private commitResult(data: MemoryData, memory: StoredMemory): StoredMemory {
    if (!Number.isSafeInteger(memory.revision)) invalid();
    if (Buffer.byteLength(JSON.stringify(data), "utf8") > MAX_MEMORY_BYTES)
      throw new RoomMemoryError("room_memory_full");
    return structuredClone(memory);
  }
  private obtain(data: MemoryData, roomId: string): StoredMemory {
    let memory = data.rooms.find((item) => item.roomId === roomId);
    if (!memory) {
      if (data.rooms.length >= 10_000) throw new RoomMemoryError("room_memory_full");
      memory = fresh(roomId);
      data.rooms.push(memory);
    }
    return memory;
  }
}
