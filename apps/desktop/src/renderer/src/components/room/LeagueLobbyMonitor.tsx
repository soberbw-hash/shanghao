import { isGameSessionActivity, type GameSessionActivity } from "@private-voice/shared";

export function isLeagueWaitingRoom(session?: GameSessionActivity): session is GameSessionActivity {
  return Boolean(
    session && ["creating", "lobby", "matchmaking", "ready-check"].includes(session.phase),
  );
}

export function getLeagueLobbyParty(session?: GameSessionActivity) {
  if (!isLeagueWaitingRoom(session) || !isGameSessionActivity(session)) return;
  const capacity =
    session.mode === "排位赛" ? 2 : session.mode === "灵活排位" ? 5 : session.partyCapacity;
  if (capacity === undefined) return;
  // The client can report a five-seat team for solo/duo. Show the actual premade limit.
  const occupied =
    session.partySize === undefined ? undefined : Math.min(session.partySize, capacity);
  return { capacity, occupied };
}

export function LeagueLobbyMonitor({
  mode,
  party,
}: {
  mode?: GameSessionActivity["mode"];
  party: NonNullable<ReturnType<typeof getLeagueLobbyParty>>;
}) {
  const { capacity, occupied } = party;
  return (
    <span className="scene-league-lobby" data-mode={mode} aria-hidden="true">
      <span
        className="scene-league-lobby-slots"
        data-capacity={capacity}
        data-dense={capacity > 8}
        style={{
          gridTemplateColumns: `repeat(${Math.min(capacity, 8)}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: capacity }, (_, index) => (
          <span key={index} data-occupied={index < (occupied ?? 0)}>
            {index < (occupied ?? 0) ? (
              <svg className="scene-league-lobby-player" viewBox="0 0 24 24">
                <circle cx="12" cy="7" r="4.5" />
                <path d="M2.5 22v-2c0-3.6 4-6.3 9.5-6.3s9.5 2.7 9.5 6.3v2Z" />
              </svg>
            ) : (
              <svg className="scene-league-lobby-empty" viewBox="0 0 24 24">
                <path d="M12 5v14M5 12h14" />
              </svg>
            )}
          </span>
        ))}
      </span>
    </span>
  );
}
