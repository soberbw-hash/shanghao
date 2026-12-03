import type { RoomMember, SceneReaction, SceneZoneId } from "@private-voice/shared";
import { memberStatus } from "./activityRules";
import { readTossTarget } from "./roomGestures";
import { characterPositions, isSeatZone } from "./sceneZones";

export type TossPlayer = { x: number; y: number; id: string; nickname: string };
export type RoomToss = {
  id: string;
  player: TossPlayer;
  sender: TossPlayer;
};

export function prepareRoomTosses(
  members: RoomMember[],
  settledZones: Record<string, SceneZoneId>,
  newestReactions: SceneReaction[],
  localId?: string,
) {
  const seated = members.flatMap((member) => {
    const zone = settledZones[member.id];
    const tone = memberStatus(member).tone;
    if (!zone || !isSeatZone(zone) || tone === "offline" || tone === "reconnecting") return [];
    const position = characterPositions[zone];
    return [{ id: member.id, nickname: member.nickname, x: position.left, y: position.top + 4 }];
  });
  const now = Date.now();
  const tosses = newestReactions
    .flatMap((reaction) => {
      const target = readTossTarget(reaction.targetPeerId);
      if (
        !target ||
        reaction.peerId === localId ||
        reaction.peerId === target ||
        now - Date.parse(reaction.createdAt) >= 1_400
      )
        return [];
      const sender = seated.find((candidate) => candidate.id === reaction.peerId);
      const player = seated.find((candidate) => candidate.id === target);
      return sender && player
        ? [
            {
              id: reaction.id,
              player,
              sender,
            },
          ]
        : [];
    })
    .slice(0, 4);
  return {
    holder: seated.find((player) => player.id === localId),
    players: seated.filter((player) => player.id !== localId),
    tosses,
  };
}
