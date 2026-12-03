import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RoomMember } from "@private-voice/shared";
import { useAudioStore } from "../../store/audioStore";
import { getStableAvatarId } from "../../utils/profile";
import {
  readAvailabilitySoundTransition,
  subscribeAvailabilitySoundTransition,
} from "../audio/availabilitySoundTransition";
import {
  availabilityArt,
  decodeAvailabilityArt,
  isAvailabilityArtSettled,
} from "./roomAvailabilityArt";

type Availability = Pick<
  RoomMember,
  "availabilityStatus" | "callModeActive" | "isMuted" | "isDeafened"
>;

/** One visual commit for the pose, desk prop, and nameplate, independent of audio/network state. */
export function useSceneAvailability(
  members: readonly RoomMember[],
  syncLocalAudio: boolean,
  visible: boolean,
) {
  const nativePhone = useAudioStore((audio) =>
    syncLocalAudio ? audio.phoneModeActive : undefined,
  );
  const localMuted = useAudioStore((audio) => syncLocalAudio && audio.isMuted);
  const localDeafened = useAudioStore((audio) => syncLocalAudio && audio.isDeafened);
  const isSwitchingAudio = useSyncExternalStore(
    subscribeAvailabilitySoundTransition,
    () => syncLocalAudio && readAvailabilitySoundTransition().active,
  );
  const previous = useRef(new Map<string, Availability>());
  const [, refresh] = useState(0);
  const pending = new Set<string>();
  const presented = new Map<string, RoomMember>();
  const next = new Map<string, Availability>();
  for (const member of members) {
    if (member.isEmptySlot) continue;
    const local = syncLocalAudio && member.isLocal;
    const callModeActive = local ? nativePhone : member.callModeActive;
    const assets = availabilityArt(
      getStableAvatarId(member.id, member.avatarId),
      callModeActive ? "phone" : member.availabilityStatus,
    ).filter((src): src is string => Boolean(src && !isAvailabilityArtSettled(src)));
    const current = {
      availabilityStatus: member.availabilityStatus,
      callModeActive,
      isMuted: local ? localMuted : member.isMuted,
      isDeafened: local ? localDeafened : member.isDeafened,
    };
    const holding = local && isSwitchingAudio;
    assets.forEach((src) => pending.add(src));
    const prior = previous.current.get(member.id);
    const status =
      holding || assets.length
        ? (prior ?? { ...current, availabilityStatus: undefined, callModeActive: undefined })
        : current;
    next.set(member.id, status);
    if (
      status.availabilityStatus !== member.availabilityStatus ||
      Boolean(status.callModeActive) !== Boolean(member.callModeActive) ||
      status.isMuted !== member.isMuted ||
      status.isDeafened !== member.isDeafened
    ) {
      presented.set(member.id, { ...member, ...status });
    }
  }
  useLayoutEffect(() => {
    previous.current = next;
  });

  const pendingKey = [...pending].sort().join("\n");
  useEffect(() => {
    if (!visible || !pendingKey) return;
    let active = true;
    for (const src of pendingKey.split("\n")) {
      void decodeAvailabilityArt(src).then(() => {
        if (active) refresh((value) => value + 1);
      });
    }
    return () => {
      active = false;
    };
  }, [pendingKey, visible]);
  return presented;
}
