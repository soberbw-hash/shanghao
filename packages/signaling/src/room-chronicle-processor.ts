import { randomUUID } from "node:crypto";
import type { CloudAsrService } from "./cloud-asr-service";
import type { CloudAiService } from "./cloud-ai-service";
import type { ChronicleAudioMessage } from "./protocol";
import { RoomChronicleSessions, type ChronicleEntry } from "./room-chronicle-sessions";
import { CHRONICLE_SUMMARY_INTERVAL_MS, roomChroniclePrompt } from "./room-chronicle-prompt";
import { cleanChronicleSpeech, readChronicleStories } from "./room-chronicle-text";
import type { ChronicleGameHint } from "./room-chronicle-game-hint";
import type { DailyRoomReportStore } from "./daily-room-report-store";
import { applyRoomMemoryNames, getRoomChronicleDate } from "@private-voice/shared";

type Speech = Pick<CloudAsrService, "isConfigured" | "transcribe">;
type Text = Pick<CloudAiService, "isConfigured" | "execute">;
// Six 30-second clips per participant fit in a three-minute batch, plus
// a minute of incoming clips from five seats while the text provider runs.
const MAX_PENDING_SEGMENTS_PER_ROOM = 40;
interface Segment {
  peerId: string;
  name: string;
  revision: number;
  sessionId: string;
  at: number;
  text: string;
  expires: number;
  gameContext?: ChronicleGameHint;
}

/** Bounded, ephemeral jobs. Never writes audio, transcript or vendor credentials to disk. */
export class RoomChronicleProcessor {
  private disposed = false;
  private readonly jobs = new Map<string, { roomId: string; controller: AbortController }>();
  private readonly seen = new Map<string, number>();
  private readonly batches = new Map<
    string,
    { segments: Segment[]; timer: ReturnType<typeof setTimeout> }
  >();
  private readonly summaries = new Map<string, AbortController>();
  private readonly backlog = new Map<string, number>();
  constructor(
    private readonly sessions: RoomChronicleSessions,
    private readonly speech: Speech,
    private readonly text: Text,
    private readonly changed: (roomId: string, entries?: ChronicleEntry[]) => void,
    private readonly batchMs = CHRONICLE_SUMMARY_INTERVAL_MS,
    private readonly reports?: Promise<DailyRoomReportStore>,
    private readonly speakerNames?: (roomId: string) => Promise<Map<string, string>>,
    private readonly gameHint?: (message: ChronicleAudioMessage) => ChronicleGameHint | undefined,
  ) {}

  configured(): boolean {
    return this.speech.isConfigured() && this.text.isConfigured();
  }

  async submit(message: ChronicleAudioMessage, name: string): Promise<void> {
    if (this.disposed) throw Error("chronicle_unavailable");
    const { roomId, sessionId, peerId, chunkId } = message;
    const revision = this.sessions.submissionRevision(roomId, sessionId, peerId);
    if (!this.configured()) throw Error("chronicle_unavailable");
    const arrivedAt = Date.now();
    const at = Math.max(arrivedAt - 180_000, Math.min(arrivedAt, message.startedAt));
    const key = `${sessionId}:${peerId}:${chunkId}`;
    for (const [id, time] of this.seen) if (Date.now() - time > 180_000) this.seen.delete(id);
    if (this.seen.has(key)) return;
    if (
      this.jobs.size >= 2 ||
      (this.backlog.get(roomId) ?? 0) >= MAX_PENDING_SEGMENTS_PER_ROOM ||
      [...this.jobs.keys()].some((id) => id.startsWith(`${sessionId}:${peerId}:`))
    )
      throw Error("chronicle_busy");
    if (this.seen.size >= 4096) throw Error("chronicle_busy");
    // Capture context before awaiting the provider; a later game/phase switch is not retroactive.
    const gameContext = this.gameHint ? this.gameHint(message) : message.gameContext;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]);
    this.jobs.set(key, { roomId, controller });
    try {
      const result = await this.speech.transcribe(
        Buffer.from(message.data, "base64"),
        message.mime,
        signal,
      );
      signal.throwIfAborted();
      if (this.sessions.submissionRevision(roomId, sessionId, peerId) !== revision) return;
      const content = cleanChronicleSpeech(result.text);
      if (!content) {
        this.seen.set(key, Date.now());
        return;
      }
      if ((this.backlog.get(roomId) ?? 0) >= MAX_PENDING_SEGMENTS_PER_ROOM)
        throw Error("chronicle_busy");
      let batch = this.batches.get(roomId);
      if (!batch) {
        const timer = setTimeout(() => {
          void this.flush(roomId);
        }, this.batchMs);
        timer.unref();
        batch = { segments: [], timer };
        this.batches.set(roomId, batch);
      }
      batch.segments.push({
        peerId,
        name: name.slice(0, 32),
        revision,
        sessionId,
        at,
        text: content,
        expires: Date.now() + 300_000,
        gameContext,
      });
      this.backlog.set(roomId, (this.backlog.get(roomId) ?? 0) + 1);
      this.seen.set(key, Date.now());
    } finally {
      if (this.jobs.get(key)?.controller === controller) this.jobs.delete(key);
    }
  }

  private async flush(roomId: string): Promise<void> {
    if (this.disposed) return;
    const batch = this.batches.get(roomId);
    if (!batch) return;
    this.batches.delete(roomId);
    clearTimeout(batch.timer);
    const ready = batch.segments
      .filter((part) => part.expires > Date.now() && this.isCurrent(roomId, part))
      .sort((a, b) => a.at - b.at);
    this.backlog.set(
      roomId,
      Math.max(0, (this.backlog.get(roomId) ?? 0) - (batch.segments.length - ready.length)),
    );
    const first = ready[0];
    if (!first) {
      const expired = batch.segments.find((part) => part.expires <= Date.now());
      if (expired) {
        this.sessions.notice(roomId, expired.sessionId, "unavailable");
        this.changed(roomId);
      }
      return;
    }
    if (this.summaries.size >= 2 || this.summaries.has(roomId)) {
      this.defer(roomId, ready);
      return;
    }
    const date = getRoomChronicleDate(first.at);
    const nextDay = ready.findIndex((part) => getRoomChronicleDate(part.at) !== date);
    const segments = nextDay === -1 ? ready : ready.slice(0, nextDay);
    if (nextDay !== -1) this.defer(roomId, ready.slice(nextDay));
    const controller = new AbortController();
    this.summaries.set(roomId, controller);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]);
    try {
      const names = await this.speakerNames?.(roomId).catch(() => new Map<string, string>());
      signal.throwIfAborted();
      const content = await this.text.execute(
        {
          type: "cloud_ai_request",
          roomId,
          peerId: first.peerId,
          requestId: randomUUID(),
          purpose: "organize",
          responseFormat: "json",
          useWebSearch: false,
          prompt: roomChroniclePrompt(
            names?.size
              ? segments.map((segment) => ({
                  ...segment,
                  name: names.get(segment.name.toLowerCase()) ?? segment.name,
                }))
              : segments,
          ),
        },
        signal,
        undefined,
        "room-chronicle",
      );
      signal.throwIfAborted();
      const stories = readChronicleStories(content, segments);
      if (!stories.length) {
        this.sessions.notice(roomId, first.sessionId, undefined);
        this.changed(roomId);
        return;
      }
      let reportStore: DailyRoomReportStore | undefined;
      if (this.reports) {
        try {
          reportStore = await this.reports;
        } catch {
          // Keep this session's generated chronicle usable if daily report storage is unavailable.
        }
      }
      signal.throwIfAborted();
      // Authorization may have changed while the organizer or report store was pending.
      if (!segments.every((part) => this.isCurrent(roomId, part))) return;
      const currentDate = getRoomChronicleDate();
      const published: ChronicleEntry[] = [];
      for (const story of stories) {
        const summary = {
          id: randomUUID(),
          at: story.at,
          text: names?.size ? applyRoomMemoryNames(story.text, names).slice(0, 800) : story.text,
        };
        if (getRoomChronicleDate(summary.at) === currentDate) {
          this.sessions.appendSubmission(
            roomId,
            first.sessionId,
            first.peerId,
            first.revision,
            summary,
          );
          published.push(summary);
        }
        reportStore?.publishChronicleRecap(roomId, summary.id, summary.text, summary.at);
      }
      this.sessions.notice(roomId, first.sessionId, undefined);
      this.changed(roomId, published);
    } catch {
      if (!controller.signal.aborted) {
        this.sessions.notice(roomId, first.sessionId, "retrying");
        this.defer(roomId, segments);
        this.changed(roomId);
        return;
      }
    } finally {
      const ownsSummary = this.summaries.get(roomId) === controller;
      if (ownsSummary) this.summaries.delete(roomId);
      // defer() keeps ownership of its segments; completed or discarded work releases it.
      if (ownsSummary && !this.batches.get(roomId)?.segments.includes(first))
        this.backlog.set(roomId, Math.max(0, (this.backlog.get(roomId) ?? 0) - segments.length));
    }
  }

  private isCurrent(roomId: string, part: Segment): boolean {
    try {
      return (
        this.sessions.submissionRevision(roomId, part.sessionId, part.peerId) === part.revision
      );
    } catch {
      return false;
    }
  }

  private defer(roomId: string, segments: Segment[]): void {
    const current = this.batches.get(roomId);
    if (current) clearTimeout(current.timer);
    const all = [...segments, ...(current?.segments ?? [])];
    const retained = all.filter((part) => part.expires > Date.now());
    this.backlog.set(
      roomId,
      Math.max(0, (this.backlog.get(roomId) ?? 0) - (all.length - retained.length)),
    );
    if (retained.length !== all.length && all[0]) {
      this.sessions.notice(roomId, all[0].sessionId, "unavailable");
      this.changed(roomId);
    }
    if (!retained.length) {
      this.batches.delete(roomId);
      return;
    }
    const timer = setTimeout(
      () => {
        void this.flush(roomId);
      },
      Math.min(Math.max(this.batchMs, 1000), 15_000),
    );
    timer.unref();
    this.batches.set(roomId, { segments: retained, timer });
  }

  cancelRoom(roomId: string): void {
    for (const job of this.jobs.values()) if (job.roomId === roomId) job.controller.abort();
    const batch = this.batches.get(roomId);
    if (batch) clearTimeout(batch.timer);
    this.batches.delete(roomId);
    this.backlog.delete(roomId);
    this.summaries.get(roomId)?.abort();
    this.summaries.delete(roomId);
  }

  dispose(): void {
    this.disposed = true;
    for (const job of this.jobs.values()) job.controller.abort();
    for (const batch of this.batches.values()) clearTimeout(batch.timer);
    for (const controller of this.summaries.values()) controller.abort();
    this.batches.clear();
    this.backlog.clear();
    this.seen.clear();
  }
}
