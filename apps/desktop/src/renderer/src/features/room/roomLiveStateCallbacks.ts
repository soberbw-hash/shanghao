import type { ReplayStateMessage } from "@private-voice/signaling";
import type { RoomChronicleViewState } from "./RoomChronicleClient";
import { useRoomStore } from "../../store/roomStore";

export function roomLiveStateCallbacks(
  isCurrentSession: () => boolean,
  onChronicleRollover: () => void,
) {
  return {
    onChronicleState: (message: RoomChronicleViewState) => {
      if (!isCurrentSession()) return;
      const { chronicle, setChronicle } = useRoomStore.getState();
      setChronicle(message);
      if (
        chronicle?.roomId === message.roomId &&
        chronicle.day &&
        message.day &&
        message.day.date > chronicle.day.date
      )
        onChronicleRollover();
    },
    onReplayState: (message: ReplayStateMessage) => {
      if (isCurrentSession()) useRoomStore.getState().setReplay(message);
    },
  };
}
