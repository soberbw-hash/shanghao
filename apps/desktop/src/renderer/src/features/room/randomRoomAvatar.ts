import { CLASSIC_ROOM_AVATAR_IDS, type BuiltInAvatarId } from "@private-voice/shared";

/** Join payload fallback accepted by relays predating the expanded random pool. */
export const randomRoomAvatar = (): BuiltInAvatarId =>
  CLASSIC_ROOM_AVATAR_IDS[Math.floor(Math.random() * CLASSIC_ROOM_AVATAR_IDS.length)]!;
