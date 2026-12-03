import { createContext, useContext, useState } from "react";
import {
  getRoomFestival,
  roomFestivalPreviewInstant,
  type RoomFestival,
} from "../features/voice-scene/roomFestivals";
import { useVisibleInterval } from "./useVisualVisibility";
import type { SetRoomPreview } from "./useRoomPreview";

export type RoomFestivalPreview = {
  date: string;
  festival?: RoomFestival;
};

export const RoomFestivalPreviewContext = createContext<{
  preview: RoomFestivalPreview | undefined;
  setPreview: SetRoomPreview<RoomFestivalPreview>;
} | null>(null);

export function useRoomFestivalPreview() {
  return useContext(RoomFestivalPreviewContext);
}

export function useRoomFestival() {
  const preview = useRoomFestivalPreview()?.preview;
  const [festival, setFestival] = useState(() => getRoomFestival(Date.now()));
  useVisibleInterval(() => setFestival(getRoomFestival(Date.now())), 30_000);
  return preview
    ? (preview.festival ?? getRoomFestival(roomFestivalPreviewInstant(preview.date)))
    : festival;
}
