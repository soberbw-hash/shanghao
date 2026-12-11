import type {
  ChronicleControlMessage,
  ChronicleAudioMessage,
  ChronicleStateMessage,
  ChronicleHistoryMessage,
  ChronicleArchiveRequest,
  ChronicleArchiveMessage,
  MemberStateMessage,
  SignalEnvelope,
} from "./protocol";
import type { WebSocket } from "ws";
import {
  getNextRoomChronicleDayStart,
  getRoomChronicleDate,
  getShanghaiCalendarDate,
  ROOM_CHRONICLE_PAGE_SIZE,
  ROOM_CHRONICLE_SOLO_GRACE_MS,
  type GameSessionActivity,
} from "@private-voice/shared";
import type { RoomManager } from "./room-manager";
import { RoomChronicleSessions, type ChronicleEntry } from "./room-chronicle-sessions";
import { isTemporaryRoomSessionId } from "../../shared/src/types/temporary-room.types";
import { RoomChronicleProcessor } from "./room-chronicle-processor";
import { selectChronicleGameHint } from "./room-chronicle-game-hint";
import { roomChronicleAdvice } from "./room-chronicle-almanac";
import type { CloudAiRuntime } from "./cloud-ai-runtime";
import { shiftShanghaiDate, type DailyRoomReportStore } from "./daily-room-report-store";

/** Receives only the room and peer identity established by the signaling connection. */
export class RoomChronicleController {
  readonly sessions = new RoomChronicleSessions();
  private readonly stoppedRooms = new Set<string>();
  private readonly soloTimers = new Map<string, NodeJS.Timeout>();
  private changed?: (roomId: string, stopped?: boolean) => void;
  private processor?: RoomChronicleProcessor;
  private chronicleRolloverTimer?: NodeJS.Timeout;
  private history?: {
    rooms: RoomManager;
    store: DailyRoomReportStore;
    send: (
      socket: WebSocket,
      message: ChronicleHistoryMessage | ChronicleStateMessage | ChronicleArchiveMessage,
    ) => boolean;
  };

  dispatch(
    socket: WebSocket,
    message: SignalEnvelope,
    rooms: RoomManager,
    send: (socket: WebSocket, response: ChronicleStateMessage) => boolean,
  ): boolean {
    if (message.type === "chronicle_archive_request") {
      this.sendArchive(socket, message);
      return true;
    }
    if (message.type !== "chronicle_control" && message.type !== "chronicle_audio") return false;
    const { roomId, peerId } = message;
    const peers = rooms.getRoom(roomId)?.peers;
    if (message.type === "chronicle_audio") {
      const peer = peers?.getPeer(peerId);
      if (peer) void this.audio(message, peer.nickname, (response) => send(socket, response));
    } else {
      this.handle(
        roomId,
        peerId,
        peers?.listConnectedPeers().map((peer) => peer.id),
        message,
        (target, response) => {
          const recipient = peers?.getPeer(target);
          if (recipient) send(recipient.socket, response);
        },
      );
    }
    return true;
  }

  configure(
    runtime: Pick<CloudAiRuntime, "speechService" | "textService">,
    changed: NonNullable<RoomChronicleController["changed"]>,
    reports?: Promise<DailyRoomReportStore>,
    speakerNames?: (roomId: string) => Promise<Map<string, string>>,
  ): void {
    this.changed = changed;
    this.processor = new RoomChronicleProcessor(
      this.sessions,
      runtime.speechService,
      runtime.textService,
      (roomId, entries) => {
        changed(roomId);
        if (entries?.length) this.broadcastChronicleEntries(roomId, entries);
      },
      undefined,
      reports,
      speakerNames,
      ({ roomId, peerId, gameContext }) => {
        const peers = this.history?.rooms.getRoom(roomId)?.peers;
        return selectChronicleGameHint(
          peers?.getPeer(peerId),
          peers?.listConnectedPeers() ?? [],
          gameContext,
        );
      },
    );
  }

  sync(roomId: string, members: readonly string[]): void {
    if (this.sessions.updateMembers(roomId, members)) this.processor?.cancelRoom(roomId);
    if (members.length < 2) this.stoppedRooms.delete(roomId);
    if (members.length !== 1) this.cancelSoloStop(roomId);
    else this.scheduleSoloStop(roomId, members[0]!);
    if (
      members.length >= 2 &&
      !isTemporaryRoomSessionId(roomId) &&
      !this.stoppedRooms.has(roomId) &&
      this.processor?.configured() &&
      !this.sessions.snapshot(roomId, members[0]!)
    ) {
      this.sessions.start(roomId, members[0]!, members);
    }
  }

  private scheduleSoloStop(roomId: string, memberId: string): void {
    if (this.soloTimers.has(roomId)) return;
    const sessionId = this.sessions.snapshot(roomId, memberId)?.sessionId;
    if (!sessionId) return;
    const timer = setTimeout(() => {
      if (this.soloTimers.get(roomId) !== timer) return;
      this.soloTimers.delete(roomId);
      if (!this.sessions.stopIfAlone(roomId, sessionId)) return;
      this.processor?.cancelRoom(roomId);
      this.changed?.(roomId, true);
    }, ROOM_CHRONICLE_SOLO_GRACE_MS);
    timer.unref();
    this.soloTimers.set(roomId, timer);
  }

  private cancelSoloStop(roomId: string): void {
    clearTimeout(this.soloTimers.get(roomId));
    this.soloTimers.delete(roomId);
  }

  async audio(
    message: ChronicleAudioMessage,
    name: string,
    send: (response: ChronicleStateMessage) => void,
  ): Promise<void> {
    try {
      if (!this.processor) throw Error("chronicle_unavailable");
      await this.processor.submit(message, name);
      send({
        type: "chronicle_state",
        roomId: message.roomId,
        chunkId: message.chunkId,
        state: this.sessions.snapshot(message.roomId, message.peerId),
      });
    } catch (error) {
      let state;
      try {
        state = this.sessions.snapshot(message.roomId, message.peerId);
      } catch {
        return;
      }
      send({
        type: "chronicle_state",
        roomId: message.roomId,
        chunkId: message.chunkId,
        state,
        error:
          error instanceof Error && error.message === "cloud_asr_http_402"
            ? "chronicle_speech_quota"
            : error instanceof Error && error.message === "chronicle_busy"
              ? "chronicle_busy"
              : "chronicle_unavailable",
      });
    }
  }

  dispose(): void {
    clearTimeout(this.chronicleRolloverTimer);
    for (const timer of this.soloTimers.values()) clearTimeout(timer);
    this.soloTimers.clear();
    this.processor?.dispose();
  }

  async startHistory(
    rooms: RoomManager,
    reports: Promise<DailyRoomReportStore>,
    send: NonNullable<RoomChronicleController["history"]>["send"],
  ): Promise<void> {
    const store = await reports;
    this.history = { rooms, store, send };
    store.compactChronicleHistory();
    this.scheduleChronicleRollover();
  }

  day(): string | undefined {
    return this.history ? getRoomChronicleDate() : undefined;
  }

  sendHistory(socket: WebSocket, roomId: string, now = Date.now()): void {
    const history = this.history;
    if (!history) return;
    const day = history.store.getChronicleDay(roomId, now);
    // Keep even large rooms' whole day within the existing per-message size limit.
    for (
      let offset = 0;
      offset < Math.max(1, day.entries.length);
      offset += ROOM_CHRONICLE_PAGE_SIZE
    ) {
      if (
        !history.send(socket, {
          type: "chronicle_history",
          roomId,
          date: day.date,
          entries: day.entries.slice(offset, offset + ROOM_CHRONICLE_PAGE_SIZE),
          replace: offset === 0 ? true : undefined,
          gameMatches: offset === 0 ? day.gameMatches : undefined,
        })
      )
        break;
    }
  }

  sendArchive(socket: WebSocket, request: ChronicleArchiveRequest, now = Date.now()): void {
    const { roomId, peerId, requestId, date } = request;
    const history = this.history;
    if (
      !history ||
      isTemporaryRoomSessionId(roomId) ||
      history.rooms.getRoom(roomId)?.peers.getPeer(peerId)?.socket !== socket
    )
      return;
    const base = { type: "chronicle_archive" as const, roomId, requestId };
    if (date === undefined) {
      const dates = history.store.getChronicleDates(roomId, now);
      const cutoff = shiftShanghaiDate(getRoomChronicleDate(now), -6);
      const recent = dates
        .filter((day) => day.date >= cutoff)
        .map((day) => history.store.getChronicleDay(roomId, now, day.date));
      const advice = roomChronicleAdvice(
        getShanghaiCalendarDate(now),
        recent,
        history.store.getRecentChronicleGames(roomId, now),
      );
      history.send(socket, { ...base, dates, advice, complete: true });
      return;
    }
    const { entries, gameMatches } = history.store.getChronicleDay(roomId, now, date);
    for (let offset = 0; offset < Math.max(1, entries.length); offset += ROOM_CHRONICLE_PAGE_SIZE) {
      const complete = offset + ROOM_CHRONICLE_PAGE_SIZE >= entries.length;
      if (
        !history.send(socket, {
          ...base,
          day: {
            date,
            entries: entries.slice(offset, offset + ROOM_CHRONICLE_PAGE_SIZE),
            ...(complete && gameMatches ? { gameMatches } : {}),
          },
          complete,
        })
      )
        break;
    }
  }

  recordMatch(
    message: MemberStateMessage,
    session: GameSessionActivity,
    identity: string,
    nickname: string,
    now: number,
  ): void {
    const history = this.history;
    const { roomId, gameMatchKey, gameMatchResult } = message;
    if (
      !history ||
      isTemporaryRoomSessionId(roomId) ||
      !history.store.recordLeagueMatch(
        roomId,
        identity,
        nickname,
        session,
        gameMatchKey,
        now,
        gameMatchResult,
      )
    )
      return;
    const { date, gameMatches } = history.store.getChronicleDay(roomId, now);
    if (!gameMatches) return;
    for (const peer of history.rooms.getRoom(roomId)?.peers.listConnectedPeers() ?? [])
      history.send(peer.socket, {
        type: "chronicle_history",
        roomId,
        date,
        entries: [],
        gameMatches,
      });
  }

  private broadcastChronicleEntries(roomId: string, stories: ChronicleEntry[]): void {
    const history = this.history;
    if (!history || isTemporaryRoomSessionId(roomId)) return;
    const date = getRoomChronicleDate();
    const entries = stories.filter((entry) => getRoomChronicleDate(entry.at) === date);
    if (!entries.length) return;
    for (const peer of history.rooms.getRoom(roomId)?.peers.listConnectedPeers() ?? [])
      history.send(peer.socket, { type: "chronicle_history", roomId, date, entries });
  }

  private scheduleChronicleRollover(): void {
    const history = this.history;
    if (!history) return;
    const now = Date.now();
    const next = getNextRoomChronicleDayStart(now);
    this.chronicleRolloverTimer = setTimeout(
      () => {
        const cutoff = Date.now();
        this.sessions.clearExpiredEntries(getRoomChronicleDate(cutoff));
        history.store.compactChronicleHistory(cutoff);
        for (const room of history.rooms.listRooms()) {
          if (isTemporaryRoomSessionId(room.roomId)) continue;
          for (const peer of room.peers.listConnectedPeers()) {
            this.sendHistory(peer.socket, room.roomId, cutoff);
            const state = this.sessions.snapshot(room.roomId, peer.id);
            if (state)
              history.send(peer.socket, { type: "chronicle_state", roomId: room.roomId, state });
          }
        }
        this.scheduleChronicleRollover();
      },
      Math.max(1, next - now),
    );
    this.chronicleRolloverTimer.unref();
  }

  handle(
    roomId: string,
    peerId: string,
    members: readonly string[] | undefined,
    message: ChronicleControlMessage,
    send: (targetPeerId: string, response: ChronicleStateMessage) => void,
  ): void {
    if (!members || isTemporaryRoomSessionId(roomId)) {
      send(peerId, { type: "chronicle_state", roomId, error: "chronicle_unavailable" });
      return;
    }
    this.sync(roomId, members);
    try {
      if (message.action === "start" && this.processor && !this.processor.configured()) {
        send(peerId, { type: "chronicle_state", roomId, error: "chronicle_unavailable" });
        return;
      }
      if (message.action === "start") {
        const id = this.sessions.start(roomId, peerId, members);
        this.stoppedRooms.delete(roomId);
        this.sessions.participate(roomId, id, peerId, true);
        if (members.length === 1) this.scheduleSoloStop(roomId, peerId);
      } else if (message.action === "participate")
        this.sessions.participate(roomId, message.sessionId!, peerId, message.enabled!);
      else if (message.action === "stop") {
        this.sessions.stop(roomId, message.sessionId!, peerId);
        this.cancelSoloStop(roomId);
        if (members.length >= 2) this.stoppedRooms.add(roomId);
      }
      if (message.action === "stop" || (message.action === "participate" && !message.enabled))
        this.processor?.cancelRoom(roomId);
      for (const target of members) {
        if (message.action === "read" && target !== peerId) continue;
        send(target, {
          type: "chronicle_state",
          roomId,
          state: this.sessions.snapshot(roomId, target),
        });
      }
    } catch {
      send(peerId, { type: "chronicle_state", roomId, error: "chronicle_forbidden" });
    }
  }
}
