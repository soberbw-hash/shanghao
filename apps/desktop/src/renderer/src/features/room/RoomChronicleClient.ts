import type {
  ChronicleAudioMessage,
  ChronicleArchiveMessage,
  ChronicleControlMessage,
  ChronicleHistoryMessage,
  ChronicleStateMessage,
  JoinAckMessage,
  SignalEnvelope,
} from "@private-voice/signaling";
import {
  matchesRoomChronicleEntryDate,
  MAX_DAILY_CHRONICLE_ENTRIES,
  ROOM_CHRONICLE_PAGE_SIZE,
  ROOM_CHRONICLE_RETENTION_DAYS,
  type LocalChronicleEntry,
  type RoomChronicleDay,
} from "@private-voice/shared";
import { readChronicleGameMatches } from "./roomChronicleTimeline";

export type ChronicleAudioPart = Omit<ChronicleAudioMessage, "type" | "roomId" | "peerId">;
export type RoomChronicleViewState = ChronicleStateMessage & {
  day?: RoomChronicleDay;
  archiveAvailable?: boolean;
  paused?: boolean;
};
type Archive = Pick<ChronicleArchiveMessage, "day" | "dates" | "advice">;
const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

const validEntries = (value: LocalChronicleEntry[], date: string) =>
  value.filter(
    (entry) =>
      entry &&
      typeof entry.id === "string" &&
      /^[\w-]{1,180}$/.test(entry.id) &&
      typeof entry.text === "string" &&
      entry.text.length > 0 &&
      entry.text.length <= 800 &&
      Number.isSafeInteger(entry.at) &&
      entry.at > 0 &&
      entry.at <= 8.64e15 &&
      matchesRoomChronicleEntryDate(entry.at, date),
  );
const optedOutSessions = new Set<string>();

/** Additive protocol: never sends a new message to an older server. */
export class RoomChronicleClient {
  private supported = false;
  private archiveSupported = false;
  private readonly archiveRequests = new Map<
    string,
    {
      date?: string;
      entries: Map<string, LocalChronicleEntry>;
      resolve: (value: Archive) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private disposed = false;
  private automaticSession?: string;
  private automaticAttemptAt = 0;
  private automaticJoining = false;
  private pausedForVisit = false;
  private lastState?: ChronicleStateMessage["state"];
  private day?: RoomChronicleDay;
  private readonly pending = new Map<
    string,
    {
      sessionId: string;
      resolve: () => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  constructor(
    private readonly roomId: string,
    private readonly peerId: string,
    private readonly send: (message: SignalEnvelope) => Promise<void>,
    private readonly changed?: (message: RoomChronicleViewState) => void,
  ) {}

  acceptJoin({
    chronicleSupported,
    chronicleDay,
    chronicleArchiveSupported,
  }: JoinAckMessage): void {
    this.capability(chronicleSupported === true, chronicleDay, chronicleArchiveSupported === true);
  }

  acceptSignal(
    message: ChronicleStateMessage | ChronicleHistoryMessage | ChronicleArchiveMessage,
  ): void {
    if (message.type === "chronicle_state") this.receive(message);
    else if (message.type === "chronicle_history") this.receiveHistory(message);
    else this.receiveArchive(message);
  }

  capability(supported: boolean, date?: string, archiveSupported = false): void {
    if (this.disposed) return;
    this.supported = supported;
    this.archiveSupported = supported && archiveSupported;
    this.clearArchiveRequests("chronicle_reconnected");
    this.day = supported && date ? { date, entries: [] } : undefined;
    this.lastState = undefined;
    this.automaticSession = undefined;
    this.rejectPending(supported ? "chronicle_reconnected" : "chronicle_unavailable");
    this.changed?.({
      type: "chronicle_state",
      roomId: this.roomId,
      available: supported,
      archiveAvailable: this.archiveSupported,
      day: this.day,
      paused: this.isPaused(),
    });
  }

  receiveHistory(message: ChronicleHistoryMessage): void {
    if (
      this.disposed ||
      !this.supported ||
      message.roomId !== this.roomId ||
      !isDate(message.date) ||
      !Array.isArray(message.entries) ||
      message.entries.length > ROOM_CHRONICLE_PAGE_SIZE ||
      (this.day && message.date < this.day.date)
    )
      return;
    const previous = this.day?.date === message.date && !message.replace ? this.day.entries : [];
    const incoming = validEntries(message.entries, message.date);
    const entries = [
      ...new Map([...previous, ...incoming].map((entry) => [entry.id, entry])).values(),
    ]
      .sort((a, b) => a.at - b.at)
      .slice(-MAX_DAILY_CHRONICLE_ENTRIES);
    const gameMatches =
      readChronicleGameMatches(message.gameMatches) ??
      (this.day?.date === message.date && !message.replace ? this.day.gameMatches : undefined);
    this.day = { date: message.date, entries, ...(gameMatches ? { gameMatches } : {}) };
    this.changed?.({
      type: "chronicle_state",
      roomId: this.roomId,
      available: true,
      archiveAvailable: this.archiveSupported,
      state: this.lastState,
      day: this.day,
      paused: this.isPaused(),
    });
  }

  receive(message: ChronicleStateMessage): void {
    if (this.disposed || !this.supported || message.roomId !== this.roomId) return;
    if (message.chunkId) {
      const pending = this.pending.get(message.chunkId);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(message.chunkId);
      if (message.error) pending.reject(new Error(message.error));
      else pending.resolve();
      if (pending.sessionId !== this.lastState?.sessionId) return;
    }
    if (!message.error || message.state) {
      if (this.lastState && this.lastState.sessionId !== message.state?.sessionId)
        this.rejectPending("chronicle_session_ended");
      this.lastState = message.state;
      if (this.isPaused()) this.pausedForVisit = true;
    }
    this.changed?.({
      ...message,
      state: message.error && !message.state ? this.lastState : message.state,
      day: this.day,
      available: this.supported,
      archiveAvailable: this.archiveSupported,
      paused: this.isPaused(),
    });
  }

  async readArchive(date?: string): Promise<Archive> {
    if (this.disposed || !this.archiveSupported || (date !== undefined && !isDate(date)))
      throw Error("chronicle_unavailable");
    if (this.archiveRequests.size >= 4) throw Error("chronicle_busy");
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const fail = (error: unknown) => {
        const pending = this.archiveRequests.get(requestId);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.archiveRequests.delete(requestId);
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error("chronicle_timeout")), 8_000);
      this.archiveRequests.set(requestId, { date, entries: new Map(), resolve, reject, timer });
      void Promise.resolve()
        .then(() =>
          this.send({
            type: "chronicle_archive_request",
            roomId: this.roomId,
            peerId: this.peerId,
            requestId,
            date,
          }),
        )
        .catch(fail);
    });
  }

  receiveArchive(message: ChronicleArchiveMessage): void {
    if (!this.archiveSupported || this.disposed || message.roomId !== this.roomId) return;
    const request = this.archiveRequests.get(message.requestId);
    if (!request || typeof message.complete !== "boolean") return;
    if (request.date && !message.error) {
      const page = message.day;
      if (
        page?.date !== request.date ||
        !Array.isArray(page.entries) ||
        page.entries.length > ROOM_CHRONICLE_PAGE_SIZE
      )
        return;
      for (const entry of validEntries(page.entries, request.date)) {
        if (request.entries.size >= MAX_DAILY_CHRONICLE_ENTRIES) break;
        request.entries.set(entry.id, entry);
      }
    }
    if (!message.complete) return;
    clearTimeout(request.timer);
    this.archiveRequests.delete(message.requestId);
    if (message.error) return request.reject(new Error(message.error));
    if (request.date) {
      const gameMatches = readChronicleGameMatches(message.day?.gameMatches);
      return request.resolve({
        day: {
          date: request.date,
          entries: [...request.entries.values()],
          ...(gameMatches ? { gameMatches } : {}),
        },
      });
    }
    const dates = Array.isArray(message.dates)
      ? message.dates
          .slice(0, ROOM_CHRONICLE_RETENTION_DAYS)
          .filter(
            (entry) =>
              entry &&
              isDate(entry.date) &&
              Number.isSafeInteger(entry.count) &&
              entry.count >= 0 &&
              entry.count <= MAX_DAILY_CHRONICLE_ENTRIES,
          )
      : [];
    const advice = message.advice;
    request.resolve({
      dates,
      advice:
        advice &&
        typeof advice.good === "string" &&
        advice.good.length <= 90 &&
        typeof advice.avoid === "string" &&
        advice.avoid.length <= 90 &&
        (advice.game === undefined ||
          (typeof advice.game === "string" && advice.game.length <= 64)) &&
        (advice.sourceDate === undefined || isDate(advice.sourceDate))
          ? advice
          : undefined,
    });
  }

  async control(
    action: ChronicleControlMessage["action"],
    sessionId?: string,
    enabled?: boolean,
  ): Promise<void> {
    if (!this.supported) throw Error("chronicle_unavailable");
    if (action === "participate" && sessionId) {
      if (this.lastState && this.lastState.sessionId !== sessionId)
        throw Error("chronicle_session_ended");
      const wasPaused = this.isPaused();
      const key = `${this.roomId}:${sessionId}`;
      this.pausedForVisit = !enabled;
      if (enabled) optedOutSessions.delete(key);
      else {
        optedOutSessions.add(key);
        if (optedOutSessions.size > 256)
          optedOutSessions.delete(optedOutSessions.values().next().value!);
      }
      if (this.isPaused() !== wasPaused)
        this.receive({ type: "chronicle_state", roomId: this.roomId, state: this.lastState });
    }
    await this.send({
      type: "chronicle_control",
      roomId: this.roomId,
      peerId: this.peerId,
      action,
      sessionId,
      enabled,
    });
  }

  /** Retry unconfirmed joins at a bounded rate; a member's stop choice wins. */
  async joinAutomatically(sessionId: string): Promise<void> {
    if (
      this.automaticJoining ||
      this.isPaused(sessionId) ||
      (this.automaticSession === sessionId && Date.now() - this.automaticAttemptAt < 10_000)
    )
      return;
    this.automaticSession = sessionId;
    this.automaticAttemptAt = Date.now();
    this.automaticJoining = true;
    try {
      await this.control("participate", sessionId, true);
    } catch (error) {
      this.automaticSession = undefined;
      throw error;
    } finally {
      this.automaticJoining = false;
    }
  }

  async audio(part: ChronicleAudioPart): Promise<void> {
    if (!this.supported || this.pending.size >= 1) throw Error("chronicle_busy");
    if (this.lastState?.sessionId !== part.sessionId) throw Error("chronicle_session_ended");
    if (this.isPaused()) throw Error("chronicle_paused");
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(part.chunkId);
        reject(new Error("chronicle_timeout"));
      }, 65_000);
      this.pending.set(part.chunkId, { sessionId: part.sessionId, resolve, reject, timer });
      const fail = (error: unknown) => {
        if (this.pending.get(part.chunkId)?.timer !== timer) return;
        clearTimeout(timer);
        this.pending.delete(part.chunkId);
        reject(error);
      };
      try {
        void this.send({
          ...part,
          type: "chronicle_audio",
          roomId: this.roomId,
          peerId: this.peerId,
        }).catch(fail);
      } catch (error) {
        fail(error);
      }
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.supported = false;
    this.rejectPending("chronicle_closed");
    this.clearArchiveRequests("chronicle_closed");
  }

  private isPaused(sessionId = this.lastState?.sessionId): boolean {
    return (
      this.pausedForVisit ||
      (sessionId !== undefined && optedOutSessions.has(`${this.roomId}:${sessionId}`))
    );
  }

  private clearArchiveRequests(reason: string): void {
    for (const { timer, reject } of this.archiveRequests.values()) {
      clearTimeout(timer);
      reject(new Error(reason));
    }
    this.archiveRequests.clear();
  }

  private rejectPending(reason: string): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }
}
