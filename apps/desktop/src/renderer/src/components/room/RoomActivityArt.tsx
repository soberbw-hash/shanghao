import { useState } from "react";
import type { BuiltInAvatarId, RoomMember } from "@private-voice/shared";
import {
  isAvailabilityImageReady,
  mealBowlArt,
  restroomPoseArt,
  restroomTissue,
  restroomToilet,
} from "../../features/voice-scene/roomAvailabilityArt";
import "./RoomActivityArt.css";

export function WorkstationActivityProp({
  member,
  avatarId,
}: {
  member: Pick<RoomMember, "availabilityStatus" | "callModeActive">;
  avatarId: BuiltInAvatarId;
}) {
  if (member.callModeActive || !member.availabilityStatus) return null;
  const tissue = member.availabilityStatus === "restroom";
  const source = tissue
    ? restroomTissue
    : member.availabilityStatus === "eating"
      ? mealBowlArt(avatarId)
      : undefined;
  return source ? (
    <span
      className="workstation-activity-prop"
      data-prop={tissue ? "tissue" : "meal"}
      data-avatar={avatarId}
      aria-hidden="true"
    >
      <img src={source} alt="" draggable={false} />
    </span>
  ) : null;
}

export function RestroomCharacterArt({ avatarId }: { avatarId: BuiltInAvatarId }) {
  const source = restroomPoseArt(avatarId);
  const [avatarReady, setAvatarReady] = useState(() => isAvailabilityImageReady(source));
  const [toiletReady, setToiletReady] = useState(() => isAvailabilityImageReady(restroomToilet));
  const ready = avatarReady && toiletReady;
  return (
    <span
      className="room-character-restroom-stage"
      data-avatar={avatarId}
      data-ready={ready || undefined}
      aria-hidden="true"
    >
      <span className="room-character-restroom-floor-shadow" />
      <img
        className="room-character-restroom-prop"
        src={restroomToilet}
        onLoad={() => setToiletReady(true)}
        onError={() => setToiletReady(false)}
        alt=""
        draggable={false}
      />
      {source ? (
        <img
          className="room-character-restroom-avatar"
          data-ready={ready || undefined}
          src={source}
          onLoad={() => setAvatarReady(true)}
          onError={() => setAvatarReady(false)}
          alt=""
          draggable={false}
        />
      ) : null}
    </span>
  );
}
