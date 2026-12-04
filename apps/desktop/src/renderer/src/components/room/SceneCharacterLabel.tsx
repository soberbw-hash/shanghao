import { gameSessionLabel, type RoomMember } from "@private-voice/shared";
import { AudioLines, DoorOpen, Gamepad2, LogOut, Phone, Utensils } from "lucide-react";

import { memberAvailabilityPresentation } from "../../features/room/memberAvailability";
import { memberStatus } from "../../features/voice-scene/activityRules";

const availabilityIcons = { away: LogOut, eating: Utensils, restroom: DoorOpen, phone: Phone };

export const SceneCharacterLabel = ({
  member,
  isAway,
}: {
  member: RoomMember;
  isAway: boolean;
}) => {
  const status = memberStatus(member);
  const availability = memberAvailabilityPresentation(
    isAway ? { ...member, sceneZone: "restroomZone" } : member,
  );
  const showConnectionState = status.tone === "offline" || status.tone === "reconnecting";
  const showAvailability = isAway || Boolean(availability);
  const isSpeaking = !showAvailability && status.tone === "speaking";
  const gameName = showAvailability ? undefined : member.gameName;
  const session = gameName === "英雄联盟" ? member.gameSession : undefined;
  const gamePhase =
    session &&
    gameSessionLabel({ phase: session.phase, mode: session.mode, source: session.source });
  const gameLabel = gamePhase
    ? `${(session?.phase === "in-game" && member.gameChampionName) || gameName} · ${gamePhase}`
    : gameName;
  const detail = showConnectionState ? status.label : (availability?.label ?? gameLabel);
  const DetailIcon = showConnectionState
    ? status.icon
    : availability
      ? availabilityIcons[availability.status]
      : Gamepad2;

  return (
    <div
      className={`room-character-label${showAvailability ? " is-availability-name" : ""}`}
      title={[member.nickname, detail, isSpeaking ? "正在说话" : undefined]
        .filter(Boolean)
        .join(" · ")}
    >
      <span className="room-character-identity">
        <strong className="room-character-nickname">{member.nickname}</strong>
        {isSpeaking && (
          <span className="room-character-speaking-indicator">
            <AudioLines aria-hidden="true" />
            <span className="sr-only">正在说话</span>
          </span>
        )}
      </span>
      {detail && (
        <span
          className="room-character-state"
          data-availability={showConnectionState ? undefined : availability?.status}
          role={!showConnectionState && availability ? "status" : undefined}
        >
          {DetailIcon && <DetailIcon aria-hidden="true" className="room-character-state-icon" />}
          <span className="room-character-state-text">{detail}</span>
        </span>
      )}
    </div>
  );
};
