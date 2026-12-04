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

function leagueMatchKey(session: Record<string, unknown>, data: Record<string, unknown>) {
  const gameId = data.gameId;
  const platform = data.platformId ?? session.platformId;
  const id = typeof gameId === "number" && Number.isSafeInteger(gameId) ? String(gameId) : gameId;
  if (typeof id !== "string" || !/^[1-9]\d{0,19}$/.test(id)) return undefined;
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
    modeFromType(config.queueType) ??
    modeFromType(config.gameMode);
  const sessionMode =
    modeFromQueue(queue.id) ??
    modeFromQueue(data.queueId) ??
    modeFromType(queue.type) ??
    modeFromType(queue.gameMode) ??
    modeFromType(data.gameMode) ??
    modeFromType(live.gameMode);
  const lobbyCustom = config.isCustom === true || config.gameType === "CUSTOM_GAME";
  const sessionCustom = data.isCustomGame === true || data.gameType === "CUSTOM_GAME";
  const lobbySelection = lobbyCustom && lobbyMode !== "训练模式" ? "自定义" : lobbyMode;
  const sessionSelection = sessionCustom && sessionMode !== "训练模式" ? "自定义" : sessionMode;
  const matchKey = phase === "in-game" ? leagueMatchKey(session, data) : undefined;
  const mode =
    phase === "client"
      ? undefined
      : partyPhases.has(phase) || phase === "creating"
        ? (lobbySelection ?? sessionSelection)
        : (sessionSelection ?? lobbySelection);
  const result: DetectedGameSessionActivity = {
    source: "league",
    phase,
    ...(mode ? { mode } : {}),
  };
  if (phase === "in-game") {
    if (matchKey) result.matchKey = matchKey;
    if (isLeagueChampionName(sample.championName)) result.championName = sample.championName;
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
  // Engine gameTime, not client launch/detection time. No timing is invented for a missing API.
  if (phase === "in-game" && validTime && typeof live.gameTime === "number") {
    const anchor = Math.round((now - live.gameTime * 1000) / 1000) * 1000;
    result.startedAt =
      previous?.phase === phase &&
      previous.mode === mode &&
      (!previous.matchKey || !result.matchKey || previous.matchKey === result.matchKey) &&
      previous.startedAt !== undefined &&
      Math.abs(previous.startedAt - anchor) <= 3000
        ? previous.startedAt
        : anchor;
    if (!result.matchKey && previous?.matchKey && previous.startedAt === result.startedAt)
      result.matchKey = previous.matchKey;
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
  const [lobby, session, live] = await Promise.all([
    connection &&
    (clientOnly || ["Lobby", "CreatingLobby", "Matchmaking", "ReadyCheck"].includes(String(phase)))
      ? readLeagueEndpoint("/lol-lobby/v2/lobby", signal, connection)
      : undefined,
    connection &&
    (clientOnly ||
      ["Matchmaking", "ChampSelect", "ReadyCheck", "GameStart", "InProgress", "Reconnect"].includes(
        String(phase),
      ))
      ? readLeagueEndpoint("/lol-gameflow/v1/session", signal, connection)
      : undefined,
    engine ??
      (!connection || clientOnly || phase === "InProgress" || phase === "GameStart"
        ? probeLive()
        : undefined),
  ]);
  if (typeof object(live).gameTime !== "number" || signal.aborted)
    return { phase, lobby, session, live };
  const [name, players] = await Promise.all([
    readLeagueEndpoint("/liveclientdata/activeplayername", signal),
    readLeagueEndpoint("/liveclientdata/playerlist", signal),
  ]);
  return { phase, lobby, session, live, championName: resolveActiveLeagueChampion(name, players) };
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
    if (this.timer && identity === this.identity) {
      this.processes = leagueProcesses;
      return;
    }
    this.stop();
    this.identity = identity;
    this.processes = leagueProcesses;
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), 5000);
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
