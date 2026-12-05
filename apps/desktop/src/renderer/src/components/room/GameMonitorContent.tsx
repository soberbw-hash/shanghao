import { gameSessionLabel, type GameSessionActivity } from "@private-voice/shared";
import { useState } from "react";

import { useVisibleInterval } from "../../hooks/useVisualVisibility";
import { getGameMonitorArtwork } from "./GameMonitorArtwork";
import { getLeagueLobbyParty, isLeagueWaitingRoom, LeagueLobbyMonitor } from "./LeagueLobbyMonitor";

const phaseLabels: Record<GameSessionActivity["phase"], string> = {
  client: "客户端中",
  creating: "创建房间",
  lobby: "房间中",
  matchmaking: "排队中",
  "ready-check": "等待确认",
  "champ-select": "选择英雄",
  loading: "加载中",
  "in-game": "对局中",
  reconnecting: "重连中",
  "post-game": "对局结束",
};

function minutesPlayed(startedAt?: number) {
  const elapsed = startedAt === undefined ? -1 : Date.now() - startedAt;
  return elapsed >= 0 && elapsed <= 12 * 3600_000 ? Math.floor(elapsed / 60_000) : undefined;
}

export function GameMonitorContent({
  gameName,
  gameSession,
  gameChampionName,
}: {
  gameName: string;
  gameSession?: GameSessionActivity;
  gameChampionName?: string;
}) {
  const league = gameName === "英雄联盟" ? gameSession : undefined;
  const waiting = isLeagueWaitingRoom(league) ? league : undefined;
  const lobbyParty = getLeagueLobbyParty(waiting);
  const startedAt = league?.phase === "in-game" ? league.startedAt : undefined;
  const [, updateMinute] = useState<number>();
  useVisibleInterval(
    () => updateMinute(minutesPlayed(startedAt)),
    startedAt === undefined ? undefined : 1000,
  );
  const minutes = minutesPlayed(startedAt);
  const mode =
    league?.mode === "排位赛" ? "单双排" : league?.mode === "灵活排位" ? "灵活组排" : league?.mode;
  const partySize = lobbyParty?.occupied ?? waiting?.partySize;
  const partyCapacity = lobbyParty?.capacity ?? waiting?.partyCapacity;
  const party = partySize && `${partySize}${partyCapacity ? `/${partyCapacity}` : "人"}`;
  const detail =
    league &&
    (minutes !== undefined
      ? `开局 ${minutes} 分钟`
      : [phaseLabels[league.phase], party].filter(Boolean).join(" · "));
  const title = league
    ? [gameName, gameSessionLabel({ ...league, partySize, partyCapacity }), gameChampionName]
        .filter(Boolean)
        .join(" · ")
    : gameName;

  return (
    <span
      className="scene-game-monitor-content scene-game-monitor-content--screenshot"
      aria-label={`正在玩 ${title}`}
      title={title}
    >
      <img
        className="scene-game-screenshot"
        src={getGameMonitorArtwork(gameName, waiting)}
        alt=""
        draggable={false}
        decoding="async"
      />
      {lobbyParty && <LeagueLobbyMonitor mode={waiting?.mode} party={lobbyParty} />}
      <span className={`scene-game-identity${league ? " scene-game-identity--league" : ""}`}>
        <span>{mode ?? gameName}</span>
        {detail && <span className="scene-game-phase">{detail}</span>}
      </span>
    </span>
  );
}
