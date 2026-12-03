import { AI_FIXED_PROMPT_RULES } from "../../shared/src/constants/ai-prompt-template-rules";
import { AI_PROMPT_GUIDANCE } from "../../shared/src/constants/ai-prompt-profiles";
import { randomUUID } from "node:crypto";
import { gameMatchesForPrompt, gameMatchPromptRules } from "./room-game-matches";

import {
  isRoomAiScopeAllowed,
  type DailyRoomReport,
  type RoomGameLibraryPage,
} from "@private-voice/shared";

import type {
  CloudAiRequestMessage,
  DailyRoomReportsMessage,
  RequestDailyRoomReportsMessage,
  SignalEnvelope,
} from "./protocol";
import { sampleChronicles, type DailyRoomReportStore } from "./daily-room-report-store";
import { CLOUD_AI_TASK_TIMEOUT_MS, type CloudAiService } from "./cloud-ai-service";
import { isCompleteRoomCommentary } from "../../shared/src/utils/daily-room-commentary";

export function canReadDailyRoomReports(request: RequestDailyRoomReportsMessage): boolean {
  return request.gameLibraryAfter !== undefined
    ? request.roomId === request.targetRoomId
    : isRoomAiScopeAllowed(request.roomId, request.targetRoomId);
}

export function dailyRoomReportPayload(
  request: RequestDailyRoomReportsMessage,
  reports: DailyRoomReport[],
  roomName?: string,
  gameLibrary?: RoomGameLibraryPage,
): DailyRoomReportsMessage {
  return {
    type: "daily_room_reports",
    roomId: request.roomId,
    targetRoomId: request.targetRoomId,
    reports: reports.map((report) => ({ ...report, roomName: roomName ?? report.roomName })),
    ...(gameLibrary ? { gameLibrary } : {}),
  };
}

export async function sendDailyRoomReports(
  request: RequestDailyRoomReportsMessage,
  ports: {
    send: (payload: SignalEnvelope) => void;
    isCurrent: () => boolean;
    roomName: () => string | undefined;
    getReports: (onUpdate: (reports: DailyRoomReport[]) => void) => Promise<DailyRoomReport[]>;
    getGameLibrary: (after: string) => Promise<RoomGameLibraryPage>;
  },
): Promise<void> {
  if (!canReadDailyRoomReports(request)) {
    ports.send({
      type: "error",
      code: "room_owner_required",
      roomId: request.roomId,
      message: "只能读取当前房间的记录。",
    });
    return;
  }
  const send = (reports: DailyRoomReport[], games?: RoomGameLibraryPage) => {
    if (ports.isCurrent())
      ports.send(dailyRoomReportPayload(request, reports, ports.roomName(), games));
  };
  if (request.gameLibraryAfter === undefined) send(await ports.getReports(send));
  else send([], await ports.getGameLibrary(request.gameLibraryAfter));
}

type Logger = (message: string, context?: Record<string, unknown>) => void;

export class DailyRoomCommentaryService {
  private readonly inFlight = new Map<string, Promise<void>>();
  private readonly retryAfter = new Map<string, number>();

  constructor(
    private readonly reports: Promise<DailyRoomReportStore>,
    private readonly cloudAi: Pick<CloudAiService, "isConfigured" | "execute">,
    private readonly logger?: Logger,
  ) {}

  async getReports(
    roomId: DailyRoomReport["roomId"],
    onUpdated?: (reports: DailyRoomReport[]) => void,
  ): Promise<DailyRoomReport[]> {
    const store = await this.reports;
    const reports = store.getHistory(roomId);
    const report = reports.find(
      (entry, index) =>
        (index === 0 || Boolean(entry.commentary)) &&
        (entry.commentaryVersion !== 2 || !isCompleteRoomCommentary(entry.commentary)) &&
        (entry.recordingRecaps?.length || entry.chronicleRecaps?.length),
    );
    if (report) {
      // Despite the legacy "cloud_ai" protocol name, CloudAiService is the
      // server-configured provider router. This never calls CloudBase AI
      // and therefore cannot consume CloudBase AI resource points.
      void this.ensure(report)
        .then(() => {
          if (!onUpdated) return;
          const latest = store.getHistory(roomId);
          const updated = latest.find((entry) => entry.date === report.date);
          if (updated?.commentaryVersion === 2 && isCompleteRoomCommentary(updated.commentary))
            onUpdated(latest);
        })
        .catch(() => undefined);
    }
    return reports;
  }

  async ensure(report: DailyRoomReport): Promise<void> {
    if (
      (report.commentaryVersion === 2 && isCompleteRoomCommentary(report.commentary)) ||
      (!report.recordingRecaps?.length &&
        !report.chronicleRecaps?.length &&
        !report.gameMatches?.length) ||
      !this.cloudAi.isConfigured()
    )
      return;
    const key = `${report.roomId}:${report.date}`;
    const retryKey = `${key}:${report.revision}`;
    const existing = this.inFlight.get(key);
    if (existing) {
      await existing;
      return;
    }
    if ((this.retryAfter.get(retryKey) ?? 0) > Date.now()) return;
    // Bound repeated attempts for unchanged reports, including invalid model responses.
    this.retryAfter.set(retryKey, Date.now() + 5 * 60_000);
    if (this.retryAfter.size > 256) this.retryAfter.delete(this.retryAfter.keys().next().value!);
    const task = this.generate(report).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, task);
    await task;
  }

  private async generate(report: DailyRoomReport): Promise<void> {
    const chronicle = report.chronicleRecaps ?? [];
    const request: CloudAiRequestMessage = {
      type: "cloud_ai_request",
      roomId: report.roomId,
      peerId: "daily-room-report",
      requestId: randomUUID(),
      purpose: "organize",
      responseFormat: "json",
      useWebSearch: false,
      prompt: [
        AI_PROMPT_GUIDANCE["room-review"],
        ...AI_FIXED_PROMPT_RULES["room-review"],
        gameMatchPromptRules,
        JSON.stringify({
          room:
            report.roomName ??
            (report.roomId === "side" ? "二号房" : report.roomId === "main" ? "一号房" : "房间"),
          participantNicknames: report.participantNicknames,
          recordingRecaps: report.recordingRecaps,
          activeMinutes: Math.round(report.activeDurationMs / 60000),
          games: report.games,
          detectedMatches: gameMatchesForPrompt(report.gameMatches ?? []),
          gameMinutesByParticipant: report.gameActivities?.map(
            ({ nickname, gameName, durationMs }) => ({
              nickname,
              gameName,
              minutes: Math.floor(durationMs / 60_000),
            }),
          ),
          chronicleEntryCount: report.chronicleRecaps?.length ?? 0,
          chronicleRecaps: sampleChronicles(chronicle.slice(0, -4), 20),
          closingChronicles: chronicle.slice(-4),
        }),
      ].join("\n"),
    };
    try {
      const signal = AbortSignal.timeout(CLOUD_AI_TASK_TIMEOUT_MS);
      for (const prompt of [
        request.prompt,
        [
          request.prompt,
          "重新写一篇约120字的完整房间回顾。只写有依据的事件，每段收成完整句子，不留悬空的结语。",
        ].join("\n"),
      ]) {
        const content = await this.cloudAi.execute(
          { ...request, prompt },
          signal,
          undefined,
          "room-review",
        );
        let parsed: { commentary?: unknown } | null;
        try {
          parsed = JSON.parse(content);
        } catch {
          continue;
        }
        if (typeof parsed?.commentary !== "string") continue;
        if (!parsed.commentary.trim()) return;
        if (!isCompleteRoomCommentary(parsed.commentary) || [...parsed.commentary].length > 1200)
          continue;
        (await this.reports).setCommentary(
          report.roomId,
          report.date,
          parsed.commentary,
          Date.now(),
          report.revision,
        );
        return;
      }
    } catch (error) {
      this.logger?.("daily room commentary generation failed", {
        roomId: report.roomId,
        date: report.date,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
