import assert from "node:assert/strict";
import test from "node:test";
import {
  gameSessionLabel,
  isGameSessionActivity,
  type GameSessionActivity,
  MemberPresenceState,
  MemberSpeakingState,
  type RoomMember,
} from "@private-voice/shared";
import {
  resolveActiveLeagueChampion,
  resolveLeagueActivity,
  LeagueActivityMonitor,
} from "../src/main/league-activity";
import { parseLeagueLockfile, parseLeagueCommandLine } from "../src/main/league-client-api";
import { memberStatus } from "../src/renderer/src/features/voice-scene/activityRules";
import { PresenceCoordinator } from "../src/renderer/src/features/room/PresenceCoordinator";
import { isSignalEnvelope } from "@private-voice/signaling";

const now = Date.UTC(2026, 9, 25, 2);
const game = (queueId: number, seconds = 1085) =>
  resolveLeagueActivity(
    {
      phase: "InProgress",
      session: {
        gameData: { queue: { id: queueId }, playerChampionSelections: [{ championId: 99 }] },
      },
      live: { gameTime: seconds, gameMode: "CLASSIC" },
    },
    undefined,
    now,
  )!;

test("lobby exposes actual party count/capacity, never names or champion selections", () => {
  const result = resolveLeagueActivity({
    phase: "Lobby",
    lobby: {
      gameConfig: { queueId: 420, maxLobbySize: 5 },
      members: [{ name: "private-A" }, { name: "private-B" }],
    },
  })!;
  assert.equal(gameSessionLabel(result), "排位赛 · 房间中 · 2/5");
  assert.equal(isGameSessionActivity(result), true);
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.equal(JSON.stringify(game(420)).includes("champion"), false);
  const unknownCapacity = resolveLeagueActivity({ phase: "Lobby", lobby: { members: [{}, {}] } })!;
  assert.equal(gameSessionLabel(unknownCapacity), "房间中 · 2人");
});

test("CN KIWI lobby and queue keep observed occupancy without inventing capacity", () => {
  const lobby = { gameConfig: { gameMode: "KIWI", queueId: 2400, maxLobbySize: 5 }, members: [{}] };
  const waiting = resolveLeagueActivity({ phase: "Lobby", lobby })!;
  assert.equal(gameSessionLabel(waiting), "大乱斗 · 房间中 · 1/5");
  assert.equal(isGameSessionActivity(waiting), true);
  const queued = resolveLeagueActivity({ phase: "Matchmaking", lobby })!;
  assert.equal(gameSessionLabel(queued), "大乱斗 · 排队中 · 1/5");
  assert.equal(resolveLeagueActivity({ phase: "Matchmaking" }, waiting)?.partySize, undefined);
  assert.equal(
    resolveLeagueActivity({ phase: "ChampSelect", lobby }, queued)?.partySize,
    undefined,
  );
});

test("ranked/ARAM/URF use engine gameTime and refresh minutes without re-broadcasting", () => {
  for (const [id, label] of [
    [420, "排位赛"],
    [440, "灵活排位"],
    [450, "大乱斗"],
    [900, "无限火力"],
    [1900, "无限火力"],
  ] as const) {
    const result = game(id);
    assert.equal(gameSessionLabel(result, now), `${label} · 18 分钟`);
    assert.equal(gameSessionLabel(result, now + 60_000), `${label} · 19 分钟`);
  }
  assert.equal(gameSessionLabel(game(420, 0), now), "排位赛 · 0 分钟");
});

test("missing/invalid game time cannot become launch time or claim a ranked mode", () => {
  const result = resolveLeagueActivity({ phase: "InProgress" }, undefined, now)!;
  assert.equal(result.startedAt, undefined);
  assert.equal(gameSessionLabel(result, now), "对局中");
  assert.equal(resolveLeagueActivity({ live: { gameTime: Number.NaN } }), undefined);
  const unknown = resolveLeagueActivity(
    { live: { gameTime: 90, gameMode: "CLASSIC" } },
    undefined,
    now,
  )!;
  assert.equal(unknown.mode, undefined);
  assert.equal(gameSessionLabel(unknown, now), "对局中 · 1 分钟");
});

test("the running engine supplies the clock even while the client still reports loading", () => {
  const championName = resolveActiveLeagueChampion("synthetic#tag", [
    { riotId: "another#tag", championName: "提莫" },
    { riotId: "synthetic#tag", championName: "亚索" },
  ]);
  assert.equal(championName, "亚索");
  assert.equal(resolveActiveLeagueChampion("missing", [{ championName: "提莫" }]), undefined);
  const result = resolveLeagueActivity(
    { phase: "GameStart", live: { gameMode: "ARAM", gameTime: 150 }, championName },
    undefined,
    now,
  );
  assert.equal(result?.championName, "亚索");
  assert.equal(result?.phase, "in-game");
  assert.equal(result?.startedAt, now - 150_000);
  assert.equal(result?.mode, "大乱斗");
  assert.equal(JSON.stringify(result).includes("#tag"), false);
});

test("queue types fill missing queue IDs and custom or practice evidence stays distinct", () => {
  const lobby = {
    gameConfig: { queueId: 0, queueType: "RANKED_SOLO_5x5", gameMode: "CLASSIC" },
    members: [{}],
  };
  assert.equal(resolveLeagueActivity({ phase: "Lobby", lobby })?.mode, "排位赛");
  assert.equal(
    resolveLeagueActivity({ phase: "Lobby", session: { gameData: { queue: { id: 420 } } } })?.mode,
    "排位赛",
  );
  assert.equal(
    resolveLeagueActivity({ phase: "Lobby", lobby: { members: [{}], queue: { id: "440" } } })?.mode,
    "灵活排位",
  );
  assert.equal(
    resolveLeagueActivity({
      phase: "InProgress",
      session: {
        gameData: { isCustomGame: true, gameMode: "ARAM" },
      },
    })?.mode,
    "自定义",
  );
  assert.equal(
    resolveLeagueActivity({
      phase: "InProgress",
      session: {
        gameData: { isCustomGame: true, gameMode: "PRACTICETOOL" },
      },
    })?.mode,
    "训练模式",
  );
  assert.equal(resolveLeagueActivity({ phase: "None", lobby: { members: [] } })?.phase, "client");
});

test("the same League match keeps context and records an explicit result without mislabeling the next match", () => {
  const session = { gameData: { gameId: 12900, platformId: "HN1", queueId: 420 } };
  const playing = resolveLeagueActivity(
    { phase: "InProgress", session, live: { gameTime: 1195 } },
    undefined,
    now - 5000,
  )!;
  const finished = resolveLeagueActivity(
    {
      phase: "InProgress",
      live: { gameTime: 1200 },
      events: { Events: [{ EventName: "GameEnd", EventTime: 1200, Result: "Win" }] },
    },
    playing,
    now,
  );
  assert.equal(finished?.mode, "排位赛");
  assert.equal(finished?.matchKey, playing.matchKey);
  assert.deepEqual(finished?.matchResult, { outcome: "win", endedAt: now });

  const endStats = { gameId: 12900, gameLength: 1200, localPlayer: { stats: { WIN: 0 } } };
  const resultFromClient = (gameId: number) =>
    resolveLeagueActivity(
      { phase: "EndOfGame", session, endStats: { ...endStats, gameId } },
      playing,
      now + 5000,
    )?.matchResult;
  assert.deepEqual(resultFromClient(12900), { outcome: "loss", endedAt: now });
  assert.equal(resultFromClient(12899), undefined);
  assert.equal(resolveLeagueActivity({ phase: "Lobby" }, finished, now)?.matchResult, undefined);
  assert.equal(
    resolveLeagueActivity(
      {
        phase: "GameStart",
        session: { gameData: { gameId: 12901, platformId: "HN1" } },
        live: { gameTime: 0 },
      },
      finished,
      now + 60_000,
    )?.mode,
    undefined,
  );
});

test("phase transitions do not preserve the last match clock; small clock jitter is coalesced", () => {
  const previous = game(420);
  const updated = resolveLeagueActivity(
    {
      phase: "InProgress",
      session: { gameData: { queue: { id: 420 } } },
      live: { gameTime: 1089.9 },
    },
    previous,
    now + 5000,
  )!;
  assert.equal(updated.startedAt, previous.startedAt);
  const ended = resolveLeagueActivity({ phase: "EndOfGame" }, previous)!;
  assert.equal(ended.startedAt, undefined);
  assert.equal(gameSessionLabel(ended), "对局已结束");
  assert.equal(
    gameSessionLabel(resolveLeagueActivity({ phase: "ChampSelect" })!),
    "对局 · 选择英雄中",
  );
  assert.equal(gameSessionLabel(resolveLeagueActivity({ phase: "None" })!), "客户端中");
  assert.equal(resolveLeagueActivity({ phase: "unknown" }), undefined);
});

test("match evidence uses a scoped game id, or the same complete roster when the platform is unavailable", () => {
  const observe = (gameData: Record<string, unknown>) =>
    resolveLeagueActivity(
      {
        phase: "InProgress",
        session: { gameData },
        live: { gameTime: 80 },
      },
      undefined,
      now,
    )?.matchKey;
  const primary = observe({ gameId: 128473, platformId: "HN1" });
  assert.match(primary ?? "", /^[a-f0-9]{64}$/);
  assert.equal(primary, observe({ gameId: "128473", platformId: "hn1" }));
  assert.notEqual(primary, observe({ gameId: 128473, platformId: "HN2" }));
  assert.notEqual(primary, observe({ gameId: 128474, platformId: "HN1" }));
  assert.equal(observe({ gameId: 128473 }), undefined);
  const playerA = { puuid: "synthetic-global-A" };
  const playerB = { puuid: "synthetic-global-B" };
  const fallback = observe({ gameId: 128473, teamOne: [playerA], teamTwo: [playerB] });
  assert.match(fallback ?? "", /^[a-f0-9]{64}$/);
  assert.equal(fallback, observe({ gameId: 128473, teamOne: [playerB], teamTwo: [playerA] }));
  assert.equal(observe({ gameId: 128473, teamOne: [playerA], teamTwo: [{}] }), undefined);
});

test("lockfile authentication only accepts the observed client pid and bounded local port", () => {
  assert.deepEqual(
    parseLeagueCommandLine(
      '"LeagueClientUx.exe" "--app-port=12345" "--remoting-auth-token=synthetic"',
    ),
    { port: 12345, password: "synthetic" },
  );
  assert.equal(
    parseLeagueCommandLine("--app-port=70000 --remoting-auth-token=synthetic"),
    undefined,
  );
  const pids = new Set([123]);
  assert.deepEqual(parseLeagueLockfile("LeagueClient:123:29999:synthetic:https", pids), {
    port: 29999,
    password: "synthetic",
  });
  for (const value of [
    "LeagueClient:124:29999:synthetic:https",
    "LeagueClient:123:70000:synthetic:https",
    "LeagueClient:123:29999:synthetic:http",
    "LeagueClient:123:29999:secret\nextra:https",
  ])
    assert.equal(parseLeagueLockfile(value, pids), undefined);
});

test("monitor does not overlap reads; stop and a replacement client reject late responses", async () => {
  const changes: (GameSessionActivity | undefined)[] = [];
  const pending: ((value: { phase: string }) => void)[] = [];
  const monitor = new LeagueActivityMonitor(
    (value) => changes.push(value),
    async () => new Promise((resolve) => pending.push(resolve)),
  );
  try {
    monitor.watch([{ ProcessName: "LeagueClient", ProcessId: 1 }]);
    await monitor.refresh();
    assert.equal(pending.length, 1);
    monitor.watch([{ ProcessName: "LeagueClient", ProcessId: 2 }]);
    pending[0]!({ phase: "Lobby" });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(changes.length, 0);
    pending[1]!({ phase: "ChampSelect" });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(changes[0]?.phase, "champ-select");
    monitor.stop();
    assert.equal(changes.at(-1), undefined);
  } finally {
    monitor.stop();
  }
});

test("wire validator rejects extra data, unknown modes, malformed clocks and impossible party counts", () => {
  const good = game(420);
  for (const value of [
    { ...good, champion: "private" },
    { ...good, mode: "<script>" },
    { ...good, startedAt: Infinity },
    { ...good, partySize: 6, partyCapacity: 5 },
  ])
    assert.equal(isGameSessionActivity(value), false);
  assert.equal(
    isSignalEnvelope({ type: "member_state", roomId: "main", peerId: "one", gameSession: good }),
    true,
  );
  assert.equal(
    isSignalEnvelope({
      type: "member_state",
      roomId: "main",
      peerId: "one",
      gameSession: { ...good, password: "private" },
    }),
    false,
  );
});

test("speaking and mute patches keep rich presence while explicit null clears it", async () => {
  const sent: Record<string, unknown>[] = [];
  const coordinator = new PresenceCoordinator({
    roomId: "main",
    peerId: "one",
    canPublish: () => true,
    send: async (value) => {
      sent.push(value as unknown as Record<string, unknown>);
      return true;
    },
  });
  const session = game(420);
  coordinator.update(false, "gaming", "gameDesk1", "英雄联盟", undefined, undefined, false, {
    ...session,
    matchKey: "a".repeat(64),
    matchResult: { outcome: "win", endedAt: now },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sent[0]?.gameSession, session);
  assert.equal(sent[0]?.gameMatchKey, "a".repeat(64));
  assert.equal(isSignalEnvelope(sent[0]), true);
  assert.deepEqual(sent[0]?.gameMatchResult, { outcome: "win", endedAt: now });
  assert.equal(
    isSignalEnvelope({ ...sent[0], gameMatchResult: { outcome: "unknown", endedAt: now } }),
    false,
  );
  assert.equal(isSignalEnvelope({ ...sent[0], gameMatchKey: "raw-id" }), false);
  assert.deepEqual(
    coordinator.enrichPartialMessage({
      type: "member_state",
      roomId: "main",
      peerId: "one",
      isSpeaking: true,
    }).gameSession,
    session,
  );
  assert.equal(
    coordinator.enrichPartialMessage({
      type: "member_state",
      roomId: "main",
      peerId: "one",
      gameSession: null,
    }).gameSession,
    null,
  );
  const member = {
    presenceState: MemberPresenceState.Online,
    speakingState: MemberSpeakingState.Speaking,
    gameName: "英雄联盟",
    gameSession: session,
  } as RoomMember;
  assert.equal(memberStatus(member, now).label, "排位赛 · 18 分钟");
  assert.equal(memberStatus(member, now).tone, "speaking");
  assert.equal(memberStatus({ ...member, isMuted: true }, now).label, "静音中");
});
