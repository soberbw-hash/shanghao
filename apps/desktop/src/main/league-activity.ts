import { createHash } from "node:crypto";
import { isLeagueChampionName } from "@private-voice/shared";
import type {
  DetectedGameSessionActivity,
  GameSessionActivity,
  LeagueMode,
} from "@private-voice/shared";
import {
  clearLeagueConnectionCache,
  isLeagueProcess,
  leagueConnection,
  readLeagueEndpoint,
} from "./league-client-api";
import type { ProcessSnapshot } from "./game-detection";

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export interface LeagueActivitySample {
  phase?: unknown;
  lobby?: unknown;
  session?: unknown;
  live?: unknown;
  events?: unknown;
  endStats?: unknown;
  championName?: string;
}
const modes: Record<number, LeagueMode> = {
  420: "排位赛",
  440: "灵活排位",
  450: "大乱斗",
  2400: "大乱斗", // CN KIWI / ARAM Mayhem; retain the mode understood by older relays.
  900: "无限火力",
  1900: "无限火力",
  400: "匹配赛",
  430: "匹配赛",
  480: "快速模式",
  490: "快速模式",
  700: "冠军杯赛",
  720: "大乱斗",
  1700: "斗魂竞技场",
  1090: "云顶之弈",
  1100: "云顶之弈",
  1130: "云顶之弈",
  1160: "云顶之弈",
};
const queueTypes: Record<string, LeagueMode> = {
  RANKED_SOLO_5X5: "排位赛",
  RANKED_FLEX_SR: "灵活排位",
  ARAM: "大乱斗",
  KIWI: "大乱斗",
  URF: "无限火力",
  ARURF: "无限火力",
  ARURF_5X5: "无限火力",
  CHERRY: "斗魂竞技场",
  TFT: "云顶之弈",
  PRACTICETOOL: "训练模式",
};
const phases: Record<string, GameSessionActivity["phase"]> = {
  None: "client",
  Lobby: "lobby",
  CreatingLobby: "creating",
  Matchmaking: "matchmaking",
  ReadyCheck: "ready-check",
  ChampSelect: "champ-select",
  GameStart: "loading",
  InProgress: "in-game",
  Reconnect: "reconnecting",
  WaitingForStats: "post-game",
  PreEndOfGame: "post-game",
  EndOfGame: "post-game",
};
const partyPhases = new Set<GameSessionActivity["phase"]>(["lobby", "matchmaking", "ready-check"]);
const phaseFromClient = (value: unknown) =>
  typeof value === "string" && Object.hasOwn(phases, value) ? phases[value] : undefined;
const modeFromQueue = (id: unknown) =>
  typeof id === "number" || (typeof id === "string" && /^\d{1,5}$/.test(id))
    ? modes[Number(id)]
    : undefined;
const modeFromType = (type: unknown) =>
  typeof type === "string" && Object.hasOwn(queueTypes, type.toUpperCase())
    ? queueTypes[type.toUpperCase()]
    : undefined;
const sessionPhases = new Set([
  "Lobby",
  "CreatingLobby",
  "Matchmaking",
  "ChampSelect",
  "ReadyCheck",
  "GameStart",
  "InProgress",
  "Reconnect",
  "PreEndOfGame",
  "WaitingForStats",
  "EndOfGame",
]);

function readGameId(gameId: unknown): string | undefined {
  const id = typeof gameId === "number" && Number.isSafeInteger(gameId) ? String(gameId) : gameId;
  return typeof id === "string" && /^[1-9]\d{0,19}$/.test(id) ? id : undefined;
}

function leagueMatchKey(session: Record<string, unknown>, data: Record<string, unknown>) {
  const platform = data.platformId ?? session.platformId;
  const id = readGameId(data.gameId);
  if (!id) return undefined;
  if (typeof platform === "string" && /^[A-Z][A-Z0-9]{1,15}$/i.test(platform))
    return createHash("sha256").update(`league:${platform.toUpperCase()}:${id}`).digest("hex");
  // Some clients omit the platform. Use a complete roster of global IDs locally when available.
  const { teamOne, teamTwo } = data;
  if (!Array.isArray(teamOne) || !teamOne.length || !Array.isArray(teamTwo) || !teamTwo.length)
    return undefined;
  const roster = [...teamOne, ...teamTwo].map((player) => object(player).puuid);
  if (
    roster.length > 20 ||
    !roster.every(
      (value): value is string => typeof value === "string" && /^[a-z0-9_-]{16,144}$/i.test(value),
    ) ||
    new Set(roster).size !== roster.length
  )
    return undefined;
  return createHash("sha256")
    .update(JSON.stringify(["league-roster", id, roster.sort()]))
    .digest("hex");
}

export const resolveActiveLeagueChampion = (playerName: unknown, players: unknown) => {
  if (typeof playerName !== "string" || !playerName || !Array.isArray(players)) return;
  const matches = players
    .map(object)
    .filter(({ riotId, summonerName }) => riotId === playerName || summonerName === playerName);
  const name = matches.length === 1 ? matches[0]?.championName : undefined;
  return isLeagueChampionName(name) ? name : undefined;
};

export function resolveLeagueActivity(
  sample: LeagueActivitySample,
  previous?: DetectedGameSessionActivity,
  now = Date.now(),
): DetectedGameSessionActivity | undefined {
  const lobby = object(sample.lobby),
    config = object(lobby.gameConfig),
    session = object(sample.session);
  const data = object(session.gameData),
    lobbyQueue = object(lobby.queue),
    queue = object(data.queue),
    live = object(sample.live);
  const validTime =
    typeof live.gameTime === "number" &&
    Number.isFinite(live.gameTime) &&
    live.gameTime >= 0 &&
    live.gameTime <= 12 * 3600;
  const partySize =
    Array.isArray(lobby.members) && lobby.members.length > 0 && lobby.members.length <= 16
      ? lobby.members.length
      : undefined;
  const clientPhase = phaseFromClient(sample.phase);
  const sessionPhase = phaseFromClient(session.phase);
  const reportedPhase =
    !clientPhase || clientPhase === "client" ? (sessionPhase ?? clientPhase) : clientPhase;
  // Some clients still report None after creating a lobby. Require an actual party and config.
  const phase =
    validTime && !partyPhases.has(reportedPhase ?? "client") && reportedPhase !== "post-game"
      ? "in-game"
      : reportedPhase && reportedPhase !== "client"
        ? reportedPhase
        : validTime
          ? "in-game"
          : partySize && Object.keys(config).length
            ? "lobby"
            : reportedPhase;
  if (!phase) return;
  const lobbyMode =
    modeFromQueue(config.queueId) ??
    modeFromQueue(lobby.queueId) ??
    modeFromQueue(lobbyQueue.id) ??
    modeFromType(config.queueType) ??
    modeFromType(lobbyQueue.type) ??
    modeFromType(config.gameMode);
  const sessionMode =
    modeFromQueue(queue.id) ??
    modeFromQueue(data.queueId) ??
    modeFromQueue(session.queueId) ??
    modeFromType(queue.type) ??
    modeFromType(queue.gameMode) ??
    modeFromType(data.gameMode) ??
    modeFromType(live.gameMode);
  const lobbyCustom = config.isCustom === true || config.gameType === "CUSTOM_GAME";
  const sessionCustom = data.isCustomGame === true || data.gameType === "CUSTOM_GAME";
  const lobbySelection = lobbyCustom && lobbyMode !== "训练模式" ? "自定义" : lobbyMode;
  const sessionSelection = sessionCustom && sessionMode !== "训练模式" ? "自定义" : sessionMode;
  const playing = phase === "in-game" || phase === "post-game";
  const matchKey = playing ? leagueMatchKey(session, data) : undefined;
  const anchor =
    playing && validTime && typeof live.gameTime === "number"
      ? Math.round((now - live.gameTime * 1000) / 1000) * 1000
      : undefined;
  const previousMatch = previous?.phase === "in-game" || previous?.phase === "post-game";
  const sameMatch =
    playing &&
    previousMatch &&
    (matchKey && previous.matchKey
      ? matchKey === previous.matchKey
      : anchor !== undefined &&
        previous.startedAt !== undefined &&
        Math.abs(previous.startedAt - anchor) <= 3000);
  const mode =
    phase === "client"
      ? undefined
      : partyPhases.has(phase) || phase === "creating"
        ? (lobbySelection ?? sessionSelection)
        : (sessionSelection ?? (sameMatch ? previous.mode : undefined) ?? lobbySelection);
  const result: DetectedGameSessionActivity = {
    source: "league",
    phase,
    ...(mode ? { mode } : {}),
  };
  if (playing) {
    const knownKey = matchKey ?? (sameMatch ? previous.matchKey : undefined);
    if (knownKey) result.matchKey = knownKey;
    const startedAt = (sameMatch ? previous.startedAt : undefined) ?? anchor;
    if (startedAt !== undefined) result.startedAt = startedAt;
    const champion = sample.championName ?? (sameMatch ? previous.championName : undefined);
    if (phase === "in-game" && isLeagueChampionName(champion)) result.championName = champion;
    const events: unknown = object(sample.events).Events;
    const end = Array.isArray(events)
      ? events
          .map(object)
          .reverse()
          .find((event) => event.EventName === "GameEnd")
      : undefined;
    if (sameMatch && previous.matchResult) {
      result.matchResult = previous.matchResult;
    } else if (
      startedAt !== undefined &&
      validTime &&
      typeof live.gameTime === "number" &&
      typeof end?.EventTime === "number" &&
      end.EventTime > 0 &&
      end.EventTime <= live.gameTime + 5 &&
      (end.Result === "Win" || end.Result === "Lose")
    ) {
      result.matchResult = {
        outcome: end.Result === "Win" ? "win" : "loss",
        endedAt: Math.min(now, Math.round(startedAt + end.EventTime * 1000)),
      };
    } else if (phase === "post-game" && sameMatch && startedAt !== undefined) {
      const stats = object(sample.endStats);
      const id = readGameId(data.gameId);
      const win = object(object(stats.localPlayer).stats).WIN;
      const length = stats.gameLength;
      if (
        id !== undefined &&
        id === readGameId(stats.gameId) &&
        (win === 0 || win === 1) &&
        mode !== "云顶之弈" &&
        mode !== "斗魂竞技场" &&
        typeof length === "number" &&
        length > 0 &&
        length <= 12 * 3600 &&
        Math.abs(now - (startedAt + length * 1000)) <= 120_000
      ) {
        result.matchResult = {
          outcome: win === 1 ? "win" : "loss",
          endedAt: Math.min(now, Math.round(startedAt + length * 1000)),
        };
      }
    }
  }
  if (partyPhases.has(phase) && partySize) {
    result.partySize = partySize;
    const capacity = config.maxLobbySize;
    if (
      typeof capacity === "number" &&
      Number.isInteger(capacity) &&
      capacity >= result.partySize &&
      capacity <= 16
    )
      result.partyCapacity = capacity;
  }
  return result;
}

export async function sampleLeagueActivity(
  processes: ProcessSnapshot[],
  signal: AbortSignal,
): Promise<LeagueActivitySample> {
  const engineRunning = processes.some((process) =>
    /^league ?of ?legends(?:\.exe)?$/i.test(process.ProcessName ?? ""),
  );
  const probeLive = () => readLeagueEndpoint("/liveclientdata/gamestats", signal);
  const engine = engineRunning ? probeLive() : undefined;
  const connection = await leagueConnection(processes).catch(() => undefined);
  if (signal.aborted) return {};
  const phase = connection
    ? await readLeagueEndpoint("/lol-gameflow/v1/gameflow-phase", signal, connection)
    : undefined;
  if (signal.aborted) return {};
  const clientOnly = !phaseFromClient(phase) || phase === "None";
  const [lobby, session, live, endStats] = await Promise.all([
    connection &&
    (clientOnly || ["Lobby", "CreatingLobby", "Matchmaking", "ReadyCheck"].includes(String(phase)))
      ? readLeagueEndpoint("/lol-lobby/v2/lobby", signal, connection)
      : undefined,
    connection && (clientOnly || sessionPhases.has(String(phase)))
      ? readLeagueEndpoint("/lol-gameflow/v1/session", signal, connection)
      : undefined,
    engine ??
      (!connection || clientOnly || phase === "InProgress" || phase === "GameStart"
        ? probeLive()
        : undefined),
    connection && phaseFromClient(phase) === "post-game"
      ? readLeagueEndpoint("/lol-end-of-game/v1/eog-stats-block", signal, connection)
      : undefined,
  ]);
  if (typeof object(live).gameTime !== "number" || signal.aborted)
    return { phase, lobby, session, live, endStats };
  const [name, players, events] = await Promise.all([
    readLeagueEndpoint("/liveclientdata/activeplayername", signal),
    readLeagueEndpoint("/liveclientdata/playerlist", signal),
    readLeagueEndpoint("/liveclientdata/eventdata", signal),
  ]);
  return {
    phase,
    lobby,
    session,
    live,
    events,
    endStats,
    championName: resolveActiveLeagueChampion(name, players),
  };
}

/** Five-second loopback reads, independent of rendering and expensive process enumeration. */
export class LeagueActivityMonitor {
  private processes: ProcessSnapshot[] = [];
  private timer?: NodeJS.Timeout;
  private controller?: AbortController;
  private generation = 0;
  private last?: DetectedGameSessionActivity;
  private identity = "";
  constructor(
    private readonly changed: (activity: DetectedGameSessionActivity | undefined) => void,
    private readonly read = sampleLeagueActivity,
  ) {}
  watch(processes: ProcessSnapshot[]): void {
    const leagueProcesses = processes.filter(isLeagueProcess);
    const identity = JSON.stringify(
      leagueProcesses.map((process) => [process.ProcessId, process.Path]).sort(),
    );
    if (!leagueProcesses.length) {
      this.stop();
      return;
    }
    this.processes = leagueProcesses;
    if (this.timer && identity === this.identity) return;
    this.generation++;
    clearLeagueConnectionCache();
    this.controller?.abort();
    this.controller = undefined;
    this.identity = identity;
    void this.refresh();
    this.timer ??= setInterval(() => void this.refresh(), 5000);
    this.timer.unref();
  }
  async refresh(): Promise<void> {
    if (this.controller || !this.processes.length) return;
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    try {
      const sample = await this.read(this.processes, controller.signal);
      if (generation !== this.generation || controller.signal.aborted) return;
      const next = resolveLeagueActivity(sample, this.last);
      if (JSON.stringify(next) !== JSON.stringify(this.last)) {
        this.last = next;
        this.changed(next);
      }
    } catch {
      if (generation === this.generation && !controller.signal.aborted && this.last) {
        this.last = undefined;
        this.changed(undefined);
      }
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }
  stop(): void {
    this.generation++;
    clearLeagueConnectionCache();
    this.controller?.abort();
    this.controller = undefined;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.processes = [];
    this.identity = "";
    if (this.last) {
      this.last = undefined;
      this.changed(undefined);
    }
  }
}
