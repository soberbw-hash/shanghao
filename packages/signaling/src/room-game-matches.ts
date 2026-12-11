import {
  isGameMatchKey,
  isLeagueMatchResult,
  LEAGUE_MODES,
  type DailyRoomGameMatch,
  type GameSessionActivity,
  type LeagueMode,
  type LeagueMatchResult,
} from "@private-voice/shared";

const MAX_GAME_AGE = 12 * 3600_000;
const CLOCK_TOLERANCE = 8_000;
export const MAX_MATCH_OBSERVATIONS = 240;

export type GameMatchObservation = {
  identityId: string;
  nickname: string;
  observedAt: number;
  startedAt?: number;
  mode?: LeagueMode;
  matchKey?: string;
  result?: LeagueMatchResult;
};

const time = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) > 0 && Number(value) < 1e14;

export function readGameMatchObservation(value: unknown): GameMatchObservation | undefined {
  if (!value || typeof value !== "object") return undefined;
  const input = value as Partial<GameMatchObservation>;
  if (
    typeof input.identityId !== "string" ||
    !input.identityId ||
    typeof input.nickname !== "string" ||
    !time(input.observedAt)
  )
    return undefined;
  const startedAt =
    time(input.startedAt) &&
    input.startedAt <= input.observedAt + CLOCK_TOLERANCE &&
    input.observedAt - input.startedAt <= MAX_GAME_AGE
      ? input.startedAt
      : undefined;
  const matchKey = isGameMatchKey(input.matchKey) ? input.matchKey : undefined;
  if (!startedAt && !matchKey) return undefined;
  const result =
    startedAt !== undefined &&
    isLeagueMatchResult(input.result) &&
    input.result.endedAt >= startedAt &&
    input.result.endedAt - startedAt <= MAX_GAME_AGE
      ? { outcome: input.result.outcome, endedAt: input.result.endedAt }
      : undefined;
  return {
    identityId: input.identityId.slice(0, 160),
    nickname: input.nickname.trim().slice(0, 32) || "朋友",
    observedAt: input.observedAt,
    startedAt,
    matchKey,
    mode: input.mode && LEAGUE_MODES.includes(input.mode) ? input.mode : undefined,
    ...(result ? { result } : {}),
  };
}

export function observeLeagueMatch(
  identityId: string,
  nickname: string,
  session: GameSessionActivity,
  matchKey: string | undefined,
  observedAt: number,
  result?: LeagueMatchResult,
) {
  if (session.source !== "league") return undefined;
  const observation = readGameMatchObservation({
    identityId,
    nickname,
    observedAt,
    startedAt: session.startedAt,
    mode: session.mode,
    matchKey,
    result: result && result.endedAt <= observedAt + CLOCK_TOLERANCE ? result : undefined,
  });
  return session.phase === "in-game" || (session.phase === "post-game" && observation?.result)
    ? observation
    : undefined;
}

const closeStarts = (a: GameMatchObservation, b: GameMatchObservation) =>
  a.startedAt !== undefined &&
  b.startedAt !== undefined &&
  Math.abs(a.startedAt - b.startedAt) <= CLOCK_TOLERANCE;

export function upsertGameMatchObservation(
  rows: GameMatchObservation[],
  incoming: GameMatchObservation,
): boolean {
  const previous = rows.find(
    (row) =>
      row.identityId === incoming.identityId &&
      (row.matchKey && incoming.matchKey
        ? row.matchKey === incoming.matchKey
        : closeStarts(row, incoming) &&
          (!row.mode || !incoming.mode || row.mode === incoming.mode)),
  );
  if (!previous) {
    rows.push(incoming);
    if (rows.length > MAX_MATCH_OBSERVATIONS) rows.shift();
    return true;
  }
  const startedAt = previous.startedAt ?? incoming.startedAt;
  const matchKey = previous.matchKey ?? incoming.matchKey;
  const mode = previous.mode ?? incoming.mode;
  const result = previous.result ?? incoming.result;
  if (
    startedAt === previous.startedAt &&
    matchKey === previous.matchKey &&
    mode === previous.mode &&
    result === previous.result &&
    incoming.nickname === previous.nickname
  )
    return false;
  Object.assign(previous, { startedAt, matchKey, mode, nickname: incoming.nickname });
  if (result) previous.result = result;
  return true;
}

const startOrObservation = (row: { startedAt?: number; observedAt: number }) =>
  row.startedAt ?? row.observedAt;

export function summarizeGameMatches(
  observations: readonly GameMatchObservation[],
): DailyRoomGameMatch[] {
  const identified = new Map<string, GameMatchObservation[]>();
  const individual: GameMatchObservation[][] = [];
  for (const row of observations) {
    if (row.matchKey) {
      const group = identified.get(row.matchKey) ?? [];
      group.push(row);
      identified.set(row.matchKey, group);
      continue;
    }
    individual.push([row]);
  }
  return [...identified.values(), ...individual]
    .map((group): DailyRoomGameMatch => {
      const members = [...new Map(group.map((row) => [row.identityId, row])).values()];
      const starts = group.flatMap((row) => (row.startedAt === undefined ? [] : [row.startedAt]));
      const mode = group.find((row) => row.mode)?.mode;
      const results = members.flatMap((row) =>
        row.result ? [{ ...row.result, nickname: row.nickname }] : [],
      );
      return {
        gameName: "英雄联盟",
        mode: group.every((row) => !row.mode || row.mode === mode) ? mode : undefined,
        startedAt: starts.sort((a, b) => a - b)[Math.floor(starts.length / 2)],
        observedAt: Math.min(...group.map((row) => row.observedAt)),
        participantNicknames: members.map((row) => row.nickname),
        sameMatch: members.length >= 2,
        ...(results.length ? { results } : {}),
      };
    })
    .sort((a, b) => startOrObservation(a) - startOrObservation(b));
}

const beijingTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  dateStyle: "short",
  timeStyle: "short",
});

export const gameMatchPromptRules =
  "对局资料使用北京时间。只有 sameMatch 为 true 才能确认这些成员在同一局，同局合并叙述，不同局各自叙述。results 只代表列出的玩家，缺少结果时不要推断输赢，任何情况下都不要推断谁同队。开打时间缺失时不要把检测时间当开打时间。近期开打时间可用于安排建议，建议要与已发生的事实区分开。";

export function gameMatchesForPrompt(matches: readonly DailyRoomGameMatch[]) {
  return matches.map(
    ({ gameName, mode, startedAt, observedAt, participantNicknames, sameMatch, results }) => ({
      gameName,
      mode,
      startedAt: startedAt === undefined ? undefined : beijingTime.format(startedAt),
      detectedAt: startedAt === undefined ? beijingTime.format(observedAt) : undefined,
      participantNicknames,
      sameMatch,
      results: results?.map(({ nickname, outcome, endedAt }) => ({
        nickname,
        outcome,
        endedAt: beijingTime.format(endedAt),
      })),
    }),
  );
}
