import { copyFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join, parse } from "node:path";
import { isCompleteRoomCommentary } from "../../shared/src/utils/daily-room-commentary";

import {
  getNextRoomChronicleDayStart,
  getRoomChronicleDate,
  getRoomChronicleDayStart,
  isStoredRoomId,
  matchesRoomChronicleEntryDate,
  MAX_DAILY_CHRONICLE_ENTRIES,
  ROOM_CHRONICLE_RETENTION_DAYS,
} from "@private-voice/shared";
import type { LocalChronicleEntry, RoomChronicleDay } from "@private-voice/shared";
import type {
  DailyRoomParticipantSummary,
  DailyRoomRecordingRecap,
  DailyRoomReport,
  GameSessionActivity,
  LeagueMatchResult,
  RoomGameLibraryPage,
  RoomGameLibraryEntry,
} from "@private-voice/shared";
import {
  MAX_MATCH_OBSERVATIONS,
  observeLeagueMatch,
  readGameMatchObservation,
  summarizeGameMatches,
  upsertGameMatchObservation,
  type GameMatchObservation,
} from "./room-game-matches";

type DailyRoomId = DailyRoomReport["roomId"];

interface PersistedDailyRoomReports {
  version: 2 | 3;
  rooms: Partial<Record<DailyRoomId, Record<string, DailyRoomReport>>>;
  participants: Partial<Record<DailyRoomId, Record<string, Record<string, string>>>>;
  gameParticipants: Partial<Record<DailyRoomId, Record<string, Record<string, string[]>>>>;
  chronicles?: Partial<Record<DailyRoomId, Record<string, LocalChronicleEntry[]>>>;
  leagueMatches?: Partial<Record<DailyRoomId, Record<string, GameMatchObservation[]>>>;
}

interface ActiveRoomState {
  count: number;
  activeSince?: number;
  participants: Map<string, string>;
}

interface ActiveGameState {
  identityId: string;
  gameName: string;
  nickname: string;
  startedAt: number;
}

interface ActiveParticipantState {
  identityId: string;
  nickname: string;
  startedAt: number;
}

interface ActiveShareState {
  identityId: string;
  nickname: string;
  startedAt: number;
}

const EMPTY_REPORTS: PersistedDailyRoomReports = {
  version: 3,
  rooms: {},
  participants: {},
  gameParticipants: {},
  chronicles: {},
  leagueMatches: {},
};
const RETAIN_DAYS = 14;

export const getShanghaiDate = getRoomChronicleDate;

export const shiftShanghaiDate = (date: string, days: number): string => {
  const base = Date.parse(`${date}T12:00:00+08:00`);
  return getShanghaiDate(base + days * 86_400_000);
};

const isRoomId = isStoredRoomId;

const createEmptyReport = (roomId: DailyRoomId, date: string): DailyRoomReport => ({
  schemaVersion: 1,
  revision: 0,
  updatedAt: new Date(getRoomChronicleDayStart(date)).toISOString(),
  roomId,
  date,
  hadActivity: false,
  participantCount: 0,
  participantNicknames: [],
  activeDurationMs: 0,
  peakConcurrent: 0,
  messageCount: 0,
  screenShareCount: 0,
  screenShareDurationMs: 0,
  games: [],
  gameActivities: [],
  participants: [],
});

const sanitizeParticipant = (value: unknown): DailyRoomParticipantSummary | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Partial<DailyRoomParticipantSummary>;
  if (typeof source.identityId !== "string" || typeof source.nickname !== "string")
    return undefined;
  if (typeof source.firstSeenAt !== "string") return undefined;
  return {
    identityId: source.identityId.slice(0, 160),
    nickname: source.nickname.slice(0, 32),
    presenceDurationMs: Math.max(0, Number(source.presenceDurationMs) || 0),
    joinSessions: Math.max(0, Number(source.joinSessions) || 0),
    gameDurationMs: Math.max(0, Number(source.gameDurationMs) || 0),
    messageCount: Math.max(0, Number(source.messageCount) || 0),
    screenShareCount: Math.max(0, Number(source.screenShareCount) || 0),
    screenShareDurationMs: Math.max(0, Number(source.screenShareDurationMs) || 0),
    firstSeenAt: source.firstSeenAt,
    lastExitAt: typeof source.lastExitAt === "string" ? source.lastExitAt : undefined,
  };
};

const uniqueNicknames = (values: unknown[]): string[] => {
  const result = new Map<string, string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const nickname = value.trim().slice(0, 32);
    if (!nickname) continue;
    const key = nickname.toLocaleLowerCase("zh-CN");
    if (!result.has(key)) result.set(key, nickname);
  }
  return [...result.values()].slice(0, 100);
};

const normalizeCommentary = (value: string): string | undefined => {
  const lines = value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (!lines.length) return undefined;
  return [...lines.join("\n")].slice(0, 1200).join("");
};

const sanitizeRecordingRecap = (value: unknown): DailyRoomRecordingRecap | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Partial<DailyRoomRecordingRecap>;
  const recordingId =
    typeof source.recordingId === "string" ? source.recordingId.slice(0, 180) : "";
  const uploadedAt = typeof source.uploadedAt === "string" ? source.uploadedAt : "";
  const description =
    typeof source.description === "string" ? source.description.trim().slice(0, 800) : "";
  if (!recordingId || !description || !Number.isFinite(Date.parse(uploadedAt))) return undefined;
  const moments = (items: unknown, limit: number) =>
    (Array.isArray(items) ? items : [])
      .filter(
        (item) =>
          item &&
          typeof item.title === "string" &&
          typeof item.description === "string" &&
          Number.isFinite(Number(item.startMs)) &&
          Number.isFinite(Number(item.endMs)),
      )
      .map((item) => ({
        title: String(item.title).trim().slice(0, 80),
        description: String(item.description).trim().slice(0, 320),
        startMs: Math.max(0, Number(item.startMs)),
        endMs: Math.max(Number(item.startMs), Number(item.endMs)),
      }))
      .filter((item) => item.title && item.description)
      .slice(0, limit);
  return {
    recordingId,
    uploadedAt,
    description,
    summary: (Array.isArray(source.summary) ? source.summary : [])
      .map((item) => String(item).trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 8),
    highlights: moments(source.highlights, 8),
    funnyMoments: moments(source.funnyMoments, 8),
    participantNicknames: uniqueNicknames(
      Array.isArray(source.participantNicknames) ? source.participantNicknames : [],
    ).slice(0, 20),
    keywords: (Array.isArray(source.keywords) ? source.keywords : [])
      .map((item) => String(item).trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 24),
  };
};

const sanitizeReport = (value: unknown, roomId: DailyRoomId, date: string): DailyRoomReport => {
  const source = value && typeof value === "object" ? (value as Partial<DailyRoomReport>) : {};
  const participantNicknames = uniqueNicknames(
    Array.isArray(source.participantNicknames) ? source.participantNicknames : [],
  );
  return {
    ...createEmptyReport(roomId, date),
    schemaVersion: 1,
    revision: Math.max(0, Number(source.revision) || 0),
    updatedAt:
      typeof source.updatedAt === "string"
        ? source.updatedAt
        : new Date(getRoomChronicleDayStart(date)).toISOString(),
    hadActivity: source.hadActivity === true,
    participantCount:
      participantNicknames.length ||
      Math.max(0, Math.min(100, Number(source.participantCount) || 0)),
    participantNicknames,
    commentaryVersion: source.commentaryVersion === 2 ? 2 : undefined,
    commentary:
      typeof source.commentary === "string" ? normalizeCommentary(source.commentary) : undefined,
    activeDurationMs: Math.max(0, Number(source.activeDurationMs) || 0),
    peakConcurrent: Math.max(0, Math.min(5, Number(source.peakConcurrent) || 0)),
    messageCount: Math.max(0, Number(source.messageCount) || 0),
    screenShareCount: Math.max(0, Number(source.screenShareCount) || 0),
    screenShareDurationMs: Math.max(0, Number(source.screenShareDurationMs) || 0),
    games: Array.isArray(source.games)
      ? source.games
          .filter((game) => game && typeof game.name === "string")
          .map((game) => ({
            name: game.name.slice(0, 64),
            participantCount: Math.max(1, Math.min(5, Number(game.participantCount) || 1)),
          }))
          .slice(0, 20)
      : [],
    gameActivities: Array.isArray(source.gameActivities)
      ? source.gameActivities
          .filter(
            (activity) =>
              activity &&
              typeof activity.nickname === "string" &&
              typeof activity.gameName === "string",
          )
          .map((activity) => ({
            ...(typeof activity.identityId === "string"
              ? { identityId: activity.identityId.slice(0, 160) }
              : {}),
            nickname: activity.nickname.slice(0, 32),
            gameName: activity.gameName.slice(0, 64),
            durationMs: Math.max(0, Number(activity.durationMs) || 0),
          }))
          .slice(0, 100)
      : [],
    participants: Array.isArray(source.participants)
      ? source.participants
          .map(sanitizeParticipant)
          .filter((participant): participant is DailyRoomParticipantSummary => Boolean(participant))
          .slice(0, 100)
      : [],
    recordingRecaps: Array.isArray(source.recordingRecaps)
      ? source.recordingRecaps
          .map(sanitizeRecordingRecap)
          .filter((recap): recap is DailyRoomRecordingRecap => Boolean(recap))
          .slice(-6)
      : [],
    chronicleRecaps: Array.isArray(source.chronicleRecaps)
      ? source.chronicleRecaps
          .filter(
            (entry) =>
              entry &&
              typeof entry.id === "string" &&
              typeof entry.createdAt === "string" &&
              Number.isFinite(Date.parse(entry.createdAt)) &&
              typeof entry.text === "string" &&
              entry.text.trim(),
          )
          .map((entry) => ({
            id: entry.id.slice(0, 180),
            createdAt: entry.createdAt,
            text: entry.text.trim().slice(0, 800),
          }))
          .slice(-MAX_DAILY_CHRONICLE_ENTRIES)
      : [],
    peakConcurrentAt:
      typeof source.peakConcurrentAt === "string" ? source.peakConcurrentAt : undefined,
    lastExit:
      source.lastExit &&
      typeof source.lastExit.nickname === "string" &&
      typeof source.lastExit.at === "string"
        ? { nickname: source.lastExit.nickname.slice(0, 32), at: source.lastExit.at }
        : undefined,
    roomId,
    date,
  };
};

export function sampleChronicles<T extends { createdAt: string }>(
  entries: readonly T[],
  limit: number,
): T[] {
  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (sorted.length <= limit) return sorted;
  const result = [sorted[0]!];
  const start = Date.parse(sorted[0]!.createdAt);
  const span = Date.parse(sorted[sorted.length - 1]!.createdAt) - start;
  let cursor = 1;
  for (let i = 1; i < limit - 1; i++) {
    const target = start + (span * i) / (limit - 1);
    const last = sorted.length - (limit - i);
    while (
      cursor < last &&
      Math.abs(Date.parse(sorted[cursor + 1]!.createdAt) - target) <
        Math.abs(Date.parse(sorted[cursor]!.createdAt) - target)
    )
      cursor++;
    result.push(sorted[cursor++]!);
  }
  return [...result, sorted[sorted.length - 1]!];
}

export class DailyRoomReportStore {
  private reports: PersistedDailyRoomReports = structuredClone(EMPTY_REPORTS);
  private readonly activeRooms = new Map<DailyRoomId, ActiveRoomState>();
  private readonly gamesByDay = new Map<string, Map<string, Set<string>>>();
  private readonly activeGames = new Map<string, ActiveGameState>();
  private readonly activeParticipants = new Map<string, ActiveParticipantState>();
  private readonly activeShares = new Map<string, ActiveShareState>();
  private writeQueue = Promise.resolve();

  private constructor(
    private readonly filePath?: string,
    private readonly log?: (message: string, context?: Record<string, unknown>) => void,
  ) {}

  static async create(
    filePath?: string,
    log?: (message: string, context?: Record<string, unknown>) => void,
  ): Promise<DailyRoomReportStore> {
    const store = new DailyRoomReportStore(filePath?.trim() || undefined, log);
    await store.load();
    return store;
  }

  getHistory(roomId: DailyRoomId, now = Date.now()): DailyRoomReport[] {
    this.closeActiveTime(roomId, now, false);
    this.closeActiveParticipants(roomId, now, false);
    this.closeActiveGames(roomId, now, false);
    this.closeActiveShares(roomId, now, false);
    const today = getShanghaiDate(now);
    return Array.from({ length: RETAIN_DAYS }, (_, index) => shiftShanghaiDate(today, -(index + 1)))
      .map((date) => sanitizeReport(this.reports.rooms[roomId]?.[date], roomId, date))
      .map((report) => {
        const gameMatches = this.getGameMatches(roomId, report.date).slice(-32);
        return {
          ...report,
          chronicleRecaps: sampleChronicles(report.chronicleRecaps ?? [], 60),
          ...(gameMatches.length ? { gameMatches } : {}),
        };
      })
      .filter((report) => report.hadActivity);
  }

  private getGameMatches(roomId: DailyRoomId, date: string) {
    return summarizeGameMatches(this.reports.leagueMatches?.[roomId]?.[date] ?? []);
  }

  getRecentGameMatches(roomId: DailyRoomId, now = Date.now()) {
    const today = getShanghaiDate(now);
    return Array.from({ length: 7 }, (_, day) => shiftShanghaiDate(today, day - 6))
      .flatMap((date) => this.getGameMatches(roomId, date))
      .slice(-20);
  }

  recordLeagueMatch(
    roomId: string,
    identityId: string,
    nickname: string,
    session: GameSessionActivity,
    matchKey: string | undefined,
    now = Date.now(),
    result?: LeagueMatchResult,
  ): boolean {
    if (!isRoomId(roomId)) return false;
    const observation = observeLeagueMatch(identityId, nickname, session, matchKey, now, result);
    if (!observation) return false;
    const days = ((this.reports.leagueMatches ??= {})[roomId] ??= {});
    const observedDate = getShanghaiDate(observation.startedAt ?? now);
    // Slight clock differences around the room's cutoff must not split a confirmed match.
    const matchingDate =
      observation.matchKey &&
      [observedDate, shiftShanghaiDate(observedDate, -1), shiftShanghaiDate(observedDate, 1)].find(
        (date) => days[date]?.some((entry) => entry.matchKey === observation.matchKey),
      );
    const date = matchingDate || observedDate;
    if (!upsertGameMatchObservation((days[date] ??= []), observation)) return false;
    this.pruneGameMatches(roomId, getShanghaiDate(now));
    const report = this.getMutableReport(roomId, Date.parse(`${date}T12:00:00+08:00`));
    report.hadActivity = true;
    report.commentary = undefined;
    this.touch(report, now);
    return true;
  }

  private pruneGameMatches(roomId: DailyRoomId, today: string): boolean {
    const days = this.reports.leagueMatches?.[roomId];
    if (!days) return false;
    const oldest = shiftShanghaiDate(today, 1 - ROOM_CHRONICLE_RETENTION_DAYS);
    const expired = Object.keys(days).filter(
      (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date < oldest,
    );
    for (const date of expired) Reflect.deleteProperty(days, date);
    return expired.length > 0;
  }

  getGameLibrary(roomId: DailyRoomId, after: string, now = Date.now()): RoomGameLibraryPage {
    const entries = new Map<string, RoomGameLibraryEntry>();
    const observe = (gameName: string, date: string) => {
      const name = gameName.trim().slice(0, 64);
      if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const previous = entries.get(name);
      if (!previous) {
        entries.set(name, { name, firstPlayedDate: date, lastPlayedDate: date });
        return;
      }
      if (date < previous.firstPlayedDate) previous.firstPlayedDate = date;
      if (date > previous.lastPlayedDate) previous.lastPlayedDate = date;
    };
    for (const [date, games] of Object.entries(this.reports.gameParticipants[roomId] ?? {})) {
      for (const name of Object.keys(games)) observe(name, date);
    }
    // Old archives may have reports without the corresponding game participant records.
    for (const report of Object.values(this.reports.rooms[roomId] ?? {})) {
      for (const game of report.games) observe(game.name, report.date);
      for (const activity of report.gameActivities) observe(activity.gameName, report.date);
    }
    const today = getShanghaiDate(now);
    for (const [key, game] of this.activeGames) {
      if (key === `${roomId}:${game.identityId}`) observe(game.gameName, today);
    }
    const names = [...entries.keys()].filter((name) => name > after).sort();
    const games = names.slice(0, 256).map((name) => entries.get(name)!);
    return { games, nextAfter: names.length > games.length ? games.at(-1)?.name : undefined };
  }

  getChronicleDay(roomId: string, now = Date.now(), date = getShanghaiDate(now)): RoomChronicleDay {
    const start = shiftShanghaiDate(getShanghaiDate(now), 1 - ROOM_CHRONICLE_RETENTION_DAYS);
    if (!isRoomId(roomId) || date < start || date > getShanghaiDate(now))
      return { date, entries: [] };
    const entries = [...(this.reports.chronicles?.[roomId]?.[date] ?? [])].sort(
      (a, b) => a.at - b.at,
    );
    const gameMatches = [
      ...this.getGameMatches(roomId, shiftShanghaiDate(date, -1)).filter((match) =>
        match.results?.some(({ endedAt }) => getShanghaiDate(endedAt) === date),
      ),
      ...this.getGameMatches(roomId, date),
    ].slice(-MAX_MATCH_OBSERVATIONS);
    return { date, entries, ...(gameMatches.length ? { gameMatches } : {}) };
  }

  getChronicleDates(roomId: string, now = Date.now()) {
    const date = getShanghaiDate(now);
    const start = shiftShanghaiDate(date, 1 - ROOM_CHRONICLE_RETENTION_DAYS);
    if (!isRoomId(roomId)) return [];
    const days = this.reports.chronicles?.[roomId] ?? {};
    const matches = this.reports.leagueMatches?.[roomId] ?? {};
    const matchDays = Object.entries(matches).flatMap(([day, observations]) => [
      day,
      ...observations.flatMap((row) => (row.result ? [getShanghaiDate(row.result.endedAt)] : [])),
    ]);
    return [...new Set([...Object.keys(days), ...matchDays])]
      .filter((key) => key >= start && key <= date)
      .sort()
      .reverse()
      .map((key) => ({ date: key, count: days[key]?.length ?? 0 }));
  }

  getChronicleRoomIds(): string[] {
    return Object.keys(this.reports.chronicles ?? {});
  }

  getRecentChronicleGames(roomId: string, now = Date.now()) {
    if (!isRoomId(roomId)) return {};
    const date = getShanghaiDate(now);
    const start = shiftShanghaiDate(date, 1 - ROOM_CHRONICLE_RETENTION_DAYS);
    return Object.fromEntries(
      Object.entries(this.reports.gameParticipants[roomId] ?? {}).filter(
        ([key]) => key >= start && key <= date,
      ),
    );
  }

  getFamiliarAccountGames(userId: string, now = Date.now()): string[] {
    const date = getShanghaiDate(now);
    const start = shiftShanghaiDate(date, 1 - RETAIN_DAYS);
    const daysByGame = new Map<string, Set<string>>();
    for (const room of Object.values(this.reports.gameParticipants)) {
      for (const [day, games] of Object.entries(room ?? {})) {
        if (day < start || day > date) continue;
        for (const [name, players] of Object.entries(games)) {
          if (!players.includes(userId)) continue;
          const days = daysByGame.get(name) ?? new Set<string>();
          days.add(day);
          daysByGame.set(name, days);
        }
      }
    }
    return [...daysByGame]
      .filter(([, days]) => days.size >= 2)
      .sort(([a, first], [b, second]) => second.size - first.size || a.localeCompare(b))
      .map(([name]) => name);
  }

  compactChronicleHistory(now = Date.now()): void {
    const today = getShanghaiDate(now);
    const cutoff = shiftShanghaiDate(today, 1 - ROOM_CHRONICLE_RETENTION_DAYS);
    let changed = false;
    for (const roomId of Object.keys(this.reports.leagueMatches ?? {}).filter(isRoomId)) {
      if (this.pruneGameMatches(roomId, today)) changed = true;
    }
    for (const days of Object.values(this.reports.chronicles ?? {})) {
      for (const date of Object.keys(days ?? {})) {
        if (date >= cutoff) continue;
        delete days![date];
        changed = true;
      }
    }
    // Older builds used this field for the live list. The daily recap only needs a sample.
    for (const days of Object.values(this.reports.rooms)) {
      for (const report of Object.values(days ?? {})) {
        const entries = report.chronicleRecaps ?? [];
        if (report.date >= today || entries.length <= 60) continue;
        report.chronicleRecaps = sampleChronicles(entries, 60);
        changed = true;
      }
    }
    if (changed) this.queueWrite();
  }

  setCommentary(
    roomId: DailyRoomId,
    date: string,
    value: string,
    now = Date.now(),
    expectedRevision?: number,
  ): boolean {
    const report = this.reports.rooms[roomId]?.[date];
    if (
      !report ||
      (report.commentaryVersion === 2 && isCompleteRoomCommentary(report.commentary)) ||
      (expectedRevision !== undefined && report.revision !== expectedRevision)
    )
      return false;
    if ([...value].length > 1200) return false;
    const commentary = normalizeCommentary(value);
    if (!commentary || !isCompleteRoomCommentary(commentary)) return false;
    report.commentary = commentary;
    report.commentaryVersion = 2;
    this.touch(report, now);
    return true;
  }

  publishRecordingRecap(
    roomIdValue: string,
    date: string,
    value: Omit<DailyRoomRecordingRecap, "uploadedAt">,
    now = Date.now(),
  ): { publishedAt: string; serverRevision: number } | undefined {
    if (!isRoomId(roomIdValue) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    const reportTimestamp = Date.parse(`${date}T12:00:00+08:00`);
    const todayTimestamp = Date.parse(`${getShanghaiDate(now)}T12:00:00+08:00`);
    const ageDays = Math.round((todayTimestamp - reportTimestamp) / 86_400_000);
    if (!Number.isFinite(reportTimestamp) || ageDays < 0 || ageDays > RETAIN_DAYS) return undefined;
    const publishedAt = new Date(now).toISOString();
    const recap = sanitizeRecordingRecap({ ...value, uploadedAt: publishedAt });
    if (!recap) return undefined;
    const report = this.getMutableReport(roomIdValue, reportTimestamp);
    report.recordingRecaps = [
      ...(report.recordingRecaps ?? []).filter(
        (candidate) => candidate.recordingId !== recap.recordingId,
      ),
      recap,
    ].slice(-6);
    // A new summary invalidates the generated commentary so the next read includes it.
    report.commentary = undefined;
    report.hadActivity = true;
    this.touch(report, now);
    return { publishedAt, serverRevision: report.revision ?? 0 };
  }

  publishChronicleRecap(
    roomIdValue: string,
    id: string,
    textValue: string,
    sourceAt: number,
    now = Date.now(),
  ): { serverRevision: number; date: string } | undefined {
    if (
      !isRoomId(roomIdValue) ||
      !/^[\w-]{1,180}$/.test(id) ||
      !Number.isFinite(sourceAt) ||
      sourceAt <= 0 ||
      sourceAt > 8.64e15
    )
      return undefined;
    if (!textValue.trim() || textValue.length > 800) return undefined;
    const date = getShanghaiDate(sourceAt);
    const reportTimestamp = Date.parse(`${date}T12:00:00+08:00`);
    const ageDays = Math.round(
      (Date.parse(`${getShanghaiDate(now)}T12:00:00+08:00`) - reportTimestamp) / 86_400_000,
    );
    if (
      !Number.isFinite(reportTimestamp) ||
      ageDays < 0 ||
      ageDays >= ROOM_CHRONICLE_RETENTION_DAYS
    )
      return undefined;
    const archive = ((this.reports.chronicles ??= {})[roomIdValue] ??= {});
    const dayEntries = (archive[date] ??= []);
    if (!dayEntries.some((entry) => entry.id === id)) {
      dayEntries.push({ id, text: textValue, at: sourceAt });
      dayEntries.sort((a, b) => a.at - b.at);
      if (dayEntries.length > MAX_DAILY_CHRONICLE_ENTRIES)
        dayEntries.splice(0, dayEntries.length - MAX_DAILY_CHRONICLE_ENTRIES);
    }
    if (ageDays > RETAIN_DAYS) {
      this.queueWrite();
      return { date, serverRevision: 0 };
    }
    const report = this.getMutableReport(roomIdValue, reportTimestamp);
    const entries = report.chronicleRecaps ?? [];
    if (entries.some((entry) => entry.id === id))
      return { serverRevision: report.revision ?? 0, date };
    const text = textValue.replace(/\s+/gu, " ").trim();
    report.chronicleRecaps = sampleChronicles(
      [...entries, { id, createdAt: new Date(sourceAt).toISOString(), text }],
      ageDays === 0 ? MAX_DAILY_CHRONICLE_ENTRIES : 60,
    );
    report.commentary = undefined;
    report.hadActivity = true;
    this.touch(report, now);
    return { serverRevision: report.revision ?? 0, date };
  }

  recordJoin(
    roomIdValue: string,
    identityId: string,
    nickname: string,
    concurrent: number,
    now = Date.now(),
  ): void {
    if (!isRoomId(roomIdValue)) return;
    this.closeActiveTime(roomIdValue, now, false);
    const report = this.getMutableReport(roomIdValue, now);
    const active = this.activeRooms.get(roomIdValue) ?? {
      count: 0,
      participants: new Map<string, string>(),
    };
    active.participants.set(identityId, nickname.slice(0, 32));
    this.addParticipants(roomIdValue, report.date, active.participants);
    if (concurrent > report.peakConcurrent) {
      report.peakConcurrent = concurrent;
      report.peakConcurrentAt = new Date(now).toISOString();
    }
    report.hadActivity = true;
    const participantKey = `${roomIdValue}:${identityId}`;
    if (!this.activeParticipants.has(participantKey)) {
      this.activeParticipants.set(participantKey, {
        identityId,
        nickname: nickname.slice(0, 32),
        startedAt: now,
      });
      const participant = this.getParticipant(report, identityId, nickname, now);
      participant.joinSessions += 1;
    } else {
      this.activeParticipants.get(participantKey)!.nickname = nickname.slice(0, 32);
    }
    if (active.count === 0) active.activeSince = now;
    active.count = concurrent;
    this.activeRooms.set(roomIdValue, active);
    this.touch(report, now);
  }

  recordLeave(
    roomIdValue: string,
    identityId: string,
    nickname: string,
    concurrent: number,
    now = Date.now(),
  ): void {
    if (!isRoomId(roomIdValue)) return;
    this.closeActiveTime(roomIdValue, now, false);
    const report = this.getMutableReport(roomIdValue, now);
    report.hadActivity = true;
    report.lastExit = { nickname: nickname.slice(0, 32), at: new Date(now).toISOString() };
    this.closeActiveParticipant(roomIdValue, identityId, now, true);
    this.closeActiveGame(roomIdValue, identityId, now, true);
    this.closeActiveShare(roomIdValue, identityId, now, true);
    const active = this.activeRooms.get(roomIdValue) ?? {
      count: concurrent,
      participants: new Map<string, string>(),
    };
    active.participants.delete(identityId);
    active.count = concurrent;
    if (concurrent === 0 && active.activeSince) {
      report.activeDurationMs += Math.max(0, now - active.activeSince);
      active.activeSince = undefined;
    }
    this.activeRooms.set(roomIdValue, active);
    this.touch(report, now);
  }

  recordMessage(
    roomIdValue: string,
    identityIdOrNow?: string | number,
    nickname?: string,
    now = Date.now(),
  ): void {
    if (!isRoomId(roomIdValue)) return;
    const identityId = typeof identityIdOrNow === "string" ? identityIdOrNow : undefined;
    if (typeof identityIdOrNow === "number") now = identityIdOrNow;
    const report = this.getMutableReport(roomIdValue, now);
    report.messageCount += 1;
    report.hadActivity = true;
    if (identityId)
      this.getParticipant(report, identityId, nickname || "朋友", now).messageCount += 1;
    this.touch(report, now);
  }

  recordGame(
    roomIdValue: string,
    identityId: string,
    nickname: string,
    gameName: string | undefined,
    now = Date.now(),
  ): void {
    if (!isRoomId(roomIdValue)) return;
    const activeKey = `${roomIdValue}:${identityId}`;
    const active = this.activeGames.get(activeKey);
    const normalizedGameName = gameName?.trim().slice(0, 64) || undefined;
    const normalizedNickname = nickname.trim().slice(0, 32) || "朋友";
    if (active && active.gameName === normalizedGameName) {
      active.nickname = normalizedNickname;
      return;
    }
    if (active) this.closeActiveGame(roomIdValue, identityId, now, true);
    if (!normalizedGameName) return;
    const report = this.getMutableReport(roomIdValue, now);
    this.recordGameDay(report, normalizedGameName, identityId);
    report.hadActivity = true;
    this.activeGames.set(activeKey, {
      identityId,
      gameName: normalizedGameName,
      nickname: normalizedNickname,
      startedAt: now,
    });
    this.touch(report, now);
  }

  private recordGameDay(report: DailyRoomReport, name: string, identityId: string): void {
    const key = `${report.roomId}:${report.date}`;
    const dayGames = this.gamesByDay.get(key) ?? new Map<string, Set<string>>();
    const players = dayGames.get(name) ?? new Set<string>();
    if (players.has(identityId)) return;
    players.add(identityId);
    dayGames.set(name, players);
    this.gamesByDay.set(key, dayGames);
    const roomGames = (this.reports.gameParticipants[report.roomId] ??= {});
    const persistedDayGames = (roomGames[report.date] ??= {});
    Object.defineProperty(persistedDayGames, name, {
      value: [...players],
      enumerable: true,
      configurable: true,
      writable: true,
    });
    report.games = [
      ...report.games.filter((game) => game.name !== name),
      { name, participantCount: players.size },
    ];
  }

  recordScreenShare(
    roomIdValue: string,
    identityId: string,
    isSharing: boolean,
    nicknameOrNow: string | number = "朋友",
    now = Date.now(),
  ): void {
    if (!isRoomId(roomIdValue)) return;
    const nickname =
      typeof nicknameOrNow === "string"
        ? nicknameOrNow
        : (this.activeParticipants.get(`${roomIdValue}:${identityId}`)?.nickname ?? "朋友");
    if (typeof nicknameOrNow === "number") now = nicknameOrNow;
    const key = `${roomIdValue}:${identityId}`;
    if (isSharing && !this.activeShares.has(key)) {
      this.activeShares.set(key, {
        identityId,
        nickname: nickname.slice(0, 32),
        startedAt: now,
      });
      const report = this.getMutableReport(roomIdValue, now);
      report.screenShareCount += 1;
      report.hadActivity = true;
      this.getParticipant(report, identityId, nickname, now).screenShareCount += 1;
      this.touch(report, now);
    } else if (!isSharing) {
      this.closeActiveShare(roomIdValue, identityId, now, true);
    }
  }

  /** Wait for queued disk commits without ending active room/game sessions. */
  async flushWrites(): Promise<void> {
    await this.writeQueue;
    if (this.writeFailure) throw new Error("daily_room_report_storage_failed");
  }

  async flush(): Promise<void> {
    const now = Date.now();
    for (const roomId of Object.keys(this.reports.rooms)) {
      this.closeActiveTime(roomId, now, true);
      this.closeActiveParticipants(roomId, now, true);
      this.closeActiveGames(roomId, now, true);
      this.closeActiveShares(roomId, now, true);
    }
    await this.writeQueue;
  }

  private closeActiveGames(roomId: DailyRoomId, now: number, stop: boolean): void {
    for (const key of [...this.activeGames.keys()]) {
      if (key.startsWith(`${roomId}:`)) {
        this.closeActiveGame(roomId, key.slice(roomId.length + 1), now, stop);
      }
    }
  }

  private closeActiveParticipants(roomId: DailyRoomId, now: number, stop: boolean): void {
    for (const key of [...this.activeParticipants.keys()]) {
      if (key.startsWith(`${roomId}:`)) {
        this.closeActiveParticipant(roomId, key.slice(roomId.length + 1), now, stop);
      }
    }
  }

  private closeActiveParticipant(
    roomId: DailyRoomId,
    identityId: string,
    now: number,
    stop: boolean,
  ): void {
    const key = `${roomId}:${identityId}`;
    const active = this.activeParticipants.get(key);
    if (!active) return;
    let cursor = active.startedAt;
    while (cursor < now) {
      const segmentEnd = Math.min(now, getNextRoomChronicleDayStart(cursor));
      const report = this.getMutableReport(roomId, cursor);
      const participant = this.getParticipant(report, identityId, active.nickname, cursor);
      participant.presenceDurationMs += Math.max(0, segmentEnd - cursor);
      if (stop && segmentEnd === now) participant.lastExitAt = new Date(now).toISOString();
      report.hadActivity = true;
      this.touch(report, segmentEnd);
      cursor = segmentEnd;
    }
    if (stop) this.activeParticipants.delete(key);
    else active.startedAt = now;
  }

  private closeActiveShares(roomId: DailyRoomId, now: number, stop: boolean): void {
    for (const key of [...this.activeShares.keys()]) {
      if (key.startsWith(`${roomId}:`)) {
        this.closeActiveShare(roomId, key.slice(roomId.length + 1), now, stop);
      }
    }
  }

  private closeActiveShare(
    roomId: DailyRoomId,
    identityId: string,
    now: number,
    stop: boolean,
  ): void {
    const key = `${roomId}:${identityId}`;
    const active = this.activeShares.get(key);
    if (!active) return;
    let cursor = active.startedAt;
    while (cursor < now) {
      const segmentEnd = Math.min(now, getNextRoomChronicleDayStart(cursor));
      const durationMs = Math.max(0, segmentEnd - cursor);
      const report = this.getMutableReport(roomId, cursor);
      report.screenShareDurationMs = (report.screenShareDurationMs ?? 0) + durationMs;
      this.getParticipant(report, identityId, active.nickname, cursor).screenShareDurationMs +=
        durationMs;
      report.hadActivity = true;
      this.touch(report, segmentEnd);
      cursor = segmentEnd;
    }
    if (stop) this.activeShares.delete(key);
    else active.startedAt = now;
  }

  private closeActiveGame(
    roomId: DailyRoomId,
    identityId: string,
    now: number,
    stop: boolean,
  ): void {
    const key = `${roomId}:${identityId}`;
    const active = this.activeGames.get(key);
    if (!active) return;
    let cursor = active.startedAt;
    while (cursor < now) {
      const segmentEnd = Math.min(now, getNextRoomChronicleDayStart(cursor));
      const report = this.getMutableReport(roomId, cursor);
      const existing = report.gameActivities.find(
        (activity) =>
          activity.nickname === active.nickname && activity.gameName === active.gameName,
      );
      this.recordGameDay(report, active.gameName, identityId);
      report.hadActivity = true;
      const durationMs = Math.max(0, segmentEnd - cursor);
      if (existing) {
        existing.durationMs += durationMs;
        existing.nickname = active.nickname;
      } else {
        report.gameActivities.push({
          nickname: active.nickname,
          gameName: active.gameName,
          durationMs,
        });
      }
      this.getParticipant(report, identityId, active.nickname, cursor).gameDurationMs += durationMs;
      report.gameActivities.sort((left, right) => right.durationMs - left.durationMs);
      this.touch(report, segmentEnd);
      cursor = segmentEnd;
    }
    if (stop) this.activeGames.delete(key);
    else active.startedAt = now;
    this.queueWrite();
  }

  private getMutableReport(roomId: DailyRoomId, now: number): DailyRoomReport {
    const date = getShanghaiDate(now);
    const roomReports = (this.reports.rooms[roomId] ??= {});
    const report = (roomReports[date] ??= createEmptyReport(roomId, date));
    this.prune(roomId, date);
    return report;
  }

  private getParticipant(
    report: DailyRoomReport,
    identityId: string,
    nickname: string,
    now: number,
  ): DailyRoomParticipantSummary {
    const participants = (report.participants ??= []);
    let participant = participants.find((entry) => entry.identityId === identityId);
    if (!participant) {
      participant = {
        identityId: identityId.slice(0, 160),
        nickname: nickname.trim().slice(0, 32) || "朋友",
        presenceDurationMs: 0,
        joinSessions: 0,
        gameDurationMs: 0,
        messageCount: 0,
        screenShareCount: 0,
        screenShareDurationMs: 0,
        firstSeenAt: new Date(now).toISOString(),
      };
      participants.push(participant);
    } else {
      participant.nickname = nickname.trim().slice(0, 32) || participant.nickname;
    }
    return participant;
  }

  private touch(report: DailyRoomReport, now: number): void {
    report.schemaVersion = 1;
    report.revision = (report.revision ?? 0) + 1;
    report.updatedAt = new Date(now).toISOString();
    this.queueWrite();
  }

  private closeActiveTime(roomId: DailyRoomId, now: number, stop: boolean): void {
    const active = this.activeRooms.get(roomId);
    if (!active?.activeSince) return;
    let cursor = active.activeSince;
    while (cursor < now) {
      const segmentEnd = Math.min(now, getNextRoomChronicleDayStart(cursor));
      const report = this.getMutableReport(roomId, cursor);
      report.activeDurationMs += Math.max(0, segmentEnd - cursor);
      report.hadActivity = true;
      report.peakConcurrent = Math.max(report.peakConcurrent, active.count);
      this.addParticipants(roomId, getShanghaiDate(cursor), active.participants);
      cursor = segmentEnd;
    }
    active.activeSince = stop ? undefined : now;
    this.queueWrite();
  }

  private addParticipants(
    roomId: DailyRoomId,
    date: string,
    participants: Map<string, string>,
  ): void {
    const roomParticipants = (this.reports.participants[roomId] ??= {});
    const dayParticipants = (roomParticipants[date] ??= {});
    for (const [identityId, nickname] of participants)
      Object.defineProperty(dayParticipants, identityId, {
        value: nickname,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    const report = this.getMutableReport(roomId, Date.parse(`${date}T12:00:00+08:00`));
    report.participantNicknames = uniqueNicknames(Object.values(dayParticipants));
    report.participantCount = report.participantNicknames.length;
  }

  private prune(roomId: DailyRoomId, today: string): void {
    if (!Object.hasOwn(this.reports.rooms, roomId)) return;
    const roomReports = this.reports.rooms[roomId]!;
    const oldest = shiftShanghaiDate(today, -RETAIN_DAYS);
    for (const date of Object.keys(roomReports)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date < oldest)
        Reflect.deleteProperty(roomReports, date);
    }
  }

  private async load(): Promise<void> {
    if (!this.filePath) return;
    for (const candidate of [this.filePath, this.getBackupPath()]) {
      try {
        const parsed = JSON.parse(
          (await readFile(candidate, "utf8")).replace(/^\uFEFF/, ""),
        ) as PersistedDailyRoomReports;
        if (!parsed?.rooms || typeof parsed.rooms !== "object")
          throw new Error("invalid_daily_room_reports");
        this.reports = {
          version: 3,
          rooms: {},
          participants: {},
          gameParticipants: {},
          chronicles: {},
          leagueMatches: {},
        };
        for (const roomId of Object.keys(parsed.rooms).filter(isRoomId)) {
          const source = parsed.rooms[roomId];
          if (!source || typeof source !== "object") continue;
          this.reports.rooms[roomId] = Object.fromEntries(
            Object.entries(source).map(([date, value]) => [
              date,
              sanitizeReport(value, roomId, date),
            ]),
          );
          const persistedParticipants = parsed.participants?.[roomId];
          if (persistedParticipants && typeof persistedParticipants === "object") {
            this.reports.participants[roomId] = structuredClone(persistedParticipants);
          } else {
            this.reports.participants[roomId] = Object.fromEntries(
              Object.entries(this.reports.rooms[roomId] ?? {}).map(([date, report]) => [
                date,
                Object.fromEntries(
                  report.participantNicknames.map((nickname, index) => [
                    `legacy:${index}:${nickname}`,
                    nickname,
                  ]),
                ),
              ]),
            );
          }
          const persistedGames = parsed.gameParticipants?.[roomId];
          if (persistedGames && typeof persistedGames === "object") {
            this.reports.gameParticipants[roomId] = structuredClone(persistedGames);
            for (const [date, games] of Object.entries(persistedGames)) {
              this.gamesByDay.set(
                `${roomId}:${date}`,
                new Map(
                  Object.entries(games).map(([name, identities]) => [name, new Set(identities)]),
                ),
              );
            }
          }
        }
        for (const roomId of Object.keys(parsed.leagueMatches ?? {}).filter(isRoomId)) {
          const days = (this.reports.leagueMatches![roomId] ??= {});
          for (const [date, rows] of Object.entries(parsed.leagueMatches?.[roomId] ?? {})) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(rows)) continue;
            const observations = rows
              .slice(-MAX_MATCH_OBSERVATIONS)
              .map(readGameMatchObservation)
              .filter((row): row is GameMatchObservation => Boolean(row));
            if (observations.length) days[date] = observations;
          }
        }
        for (const roomId of new Set([
          ...Object.keys(parsed.rooms).filter(isRoomId),
          ...Object.keys(parsed.chronicles ?? {}).filter(isRoomId),
        ])) {
          const archive = (this.reports.chronicles![roomId] ??= {});
          const stored = parsed.chronicles?.[roomId] ?? {};
          const legacy = this.reports.rooms[roomId] ?? {};
          for (const date of new Set([...Object.keys(legacy), ...Object.keys(stored)])) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
            const legacyEntries = (legacy[date]?.chronicleRecaps ?? []).map(
              ({ id, createdAt, text }) => ({ id, text, at: Date.parse(createdAt) }),
            );
            const savedEntries = stored[date];
            const entries = [
              ...legacyEntries,
              ...(Array.isArray(savedEntries) ? savedEntries : []),
            ].filter(
              (entry) =>
                entry &&
                typeof entry.id === "string" &&
                /^[\w-]{1,180}$/.test(entry.id) &&
                typeof entry.text === "string" &&
                entry.text.trim() &&
                entry.text.length <= 800 &&
                Number.isSafeInteger(entry.at) &&
                entry.at > 0 &&
                entry.at <= 8.64e15 &&
                matchesRoomChronicleEntryDate(entry.at, date),
            );
            if (entries.length)
              archive[date] = [
                ...new Map(entries.map(({ id, at, text }) => [id, { id, at, text }])).values(),
              ]
                .sort((a, b) => a.at - b.at)
                .slice(-MAX_DAILY_CHRONICLE_ENTRIES);
          }
        }
        return;
      } catch (error) {
        this.log?.("daily room reports candidate unavailable", {
          source: candidate,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private writeFailure?: unknown;

  private queueWrite(): void {
    if (!this.filePath) return;
    const snapshot = JSON.stringify(this.reports, null, 2);
    this.writeQueue = this.writeQueue
      .catch(() => undefined)
      .then(async () => {
        const temporaryPath = `${this.filePath}.tmp`;
        await mkdir(dirname(this.filePath!), { recursive: true });
        await copyFile(this.filePath!, this.getBackupPath()).catch(() => undefined);
        await unlink(temporaryPath).catch(() => undefined);
        await writeFile(temporaryPath, snapshot, { encoding: "utf8", flag: "wx" });
        await rename(temporaryPath, this.filePath!);
        this.writeFailure = undefined;
      })
      .catch((error) => {
        this.writeFailure = error;
        this.log?.("daily room reports write failed", { error: String(error) });
      });
  }

  private getBackupPath(): string {
    const parsed = parse(this.filePath!);
    return join(parsed.dir, `${parsed.name}.backup${parsed.ext || ".json"}`);
  }
}
