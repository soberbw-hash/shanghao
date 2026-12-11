import {
  applyRoomMemoryNames,
  getRoomChronicleDate,
  isLeagueMatchResult,
  leagueModeLabel,
  LEAGUE_MODES,
  type DailyRoomGameMatch,
  type LocalChronicleEntry,
} from "@private-voice/shared";

export const chronicleTimeFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const validTime = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value < 1e14;
const validName = (name: unknown): name is string =>
  typeof name === "string" && name.length > 0 && name.length <= 32;

export function readChronicleGameMatches(value: unknown): DailyRoomGameMatch[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.slice(0, 240).flatMap((row: DailyRoomGameMatch) => {
    if (
      !row ||
      row.gameName !== "英雄联盟" ||
      !validTime(row.observedAt) ||
      (row.mode !== undefined && !LEAGUE_MODES.includes(row.mode)) ||
      (row.startedAt !== undefined && !validTime(row.startedAt)) ||
      !Array.isArray(row.participantNicknames) ||
      row.participantNicknames.length > 16 ||
      !row.participantNicknames.every(validName) ||
      typeof row.sameMatch !== "boolean"
    )
      return [];
    const results = Array.isArray(row.results)
      ? row.results
          .slice(0, 16)
          .filter((result) => isLeagueMatchResult(result) && validName(result.nickname))
          .map(({ outcome, endedAt, nickname }) => ({ outcome, endedAt, nickname }))
      : undefined;
    return [
      {
        gameName: row.gameName,
        mode: row.mode,
        observedAt: row.observedAt,
        startedAt: row.startedAt,
        participantNicknames: row.participantNicknames,
        sameMatch: row.sameMatch,
        ...(results?.length ? { results } : {}),
      },
    ];
  });
}

export function buildChronicleTimeline(
  entries: readonly LocalChronicleEntry[],
  matches: readonly DailyRoomGameMatch[],
  names: ReadonlyMap<string, string>,
  date?: string,
) {
  const displayName = (name: string) => names.get(name.toLowerCase()) ?? name;
  const isOnDate = (at: number) => !date || getRoomChronicleDate(at) === date;
  const matchEvents = matches.flatMap((match, index) => {
    const players = match.participantNicknames.map(displayName).join("、");
    const mode = leagueModeLabel(match.mode);
    const game = `《${match.gameName}》${mode ? ` · ${mode}` : ""}`;
    const at = match.startedAt ?? match.observedAt;
    const key = `match:${at}:${index}`;
    const start =
      match.startedAt === undefined
        ? players
          ? `检测到 ${players} 正在玩${game}`
          : `检测到${game}对局`
        : players
          ? `${players} ${match.sameMatch ? "一起" : ""}开始了${game}`
          : `${game}开局`;
    const events = isOnDate(at) ? [{ kind: "match" as const, key, at, text: start }] : [];
    for (const outcome of ["win", "loss"] as const) {
      const results = match.results?.filter(
        (result) => result.outcome === outcome && isOnDate(result.endedAt),
      );
      if (!results?.length) continue;
      events.push({
        kind: "match",
        key: `${key}:${outcome}`,
        at: Math.min(...results.map(({ endedAt }) => endedAt)),
        text: `${results.map(({ nickname }) => displayName(nickname)).join("、")} ${outcome === "win" ? "赢下" : "输掉"}了这局${game}`,
      });
    }
    return events;
  });
  return [
    ...entries.map((entry) => ({
      kind: "note" as const,
      key: entry.id,
      at: entry.at,
      text: applyRoomMemoryNames(entry.text, names),
    })),
    ...matchEvents,
  ].sort((a, b) => a.at - b.at || Number(a.kind === "note") - Number(b.kind === "note"));
}
