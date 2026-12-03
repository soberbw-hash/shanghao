import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  getLeagueLobbyParty,
  isLeagueWaitingRoom,
  LeagueLobbyMonitor,
} from "../src/renderer/src/components/room/LeagueLobbyMonitor";
import type { GameSessionActivity } from "@private-voice/shared";

test("waiting room seats follow the party and disappear during a match", () => {
  const session: GameSessionActivity = {
    source: "league",
    phase: "lobby",
    mode: "大乱斗",
    partySize: 1,
    partyCapacity: 5,
  };
  assert.equal(isLeagueWaitingRoom(session), true);
  const party = getLeagueLobbyParty(session);
  assert.deepEqual(party, { capacity: 5, occupied: 1 });
  if (!party) throw new Error("expected party");
  const markup = renderToStaticMarkup(
    createElement(LeagueLobbyMonitor, { mode: session.mode, party }),
  );
  assert.equal((markup.match(/data-occupied="true"/g) ?? []).length, 1);
  assert.equal((markup.match(/data-occupied="false"/g) ?? []).length, 4);
  assert.match(markup, /data-mode="大乱斗"/);
  for (const invalid of [
    undefined,
    { ...session, partyCapacity: undefined },
    { ...session, partySize: 6 },
    { ...session, phase: "in-game" as const },
    { ...session, phase: "champ-select" as const },
  ])
    assert.equal(getLeagueLobbyParty(invalid), undefined);
});

test("solo/duo and flex show two and five premade seats while the room is forming", () => {
  const session = { source: "league", phase: "creating" } as const;
  assert.deepEqual(getLeagueLobbyParty({ ...session, mode: "排位赛" }), {
    capacity: 2,
    occupied: undefined,
  });
  assert.deepEqual(
    getLeagueLobbyParty({ ...session, mode: "排位赛", partySize: 1, partyCapacity: 5 }),
    {
      capacity: 2,
      occupied: 1,
    },
  );
  assert.deepEqual(getLeagueLobbyParty({ ...session, mode: "灵活排位", partySize: 2 }), {
    capacity: 5,
    occupied: 2,
  });
});
