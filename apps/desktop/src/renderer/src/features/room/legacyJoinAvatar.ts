import { CLASSIC_ROOM_AVATAR_IDS, type BuiltInAvatarId } from "@private-voice/shared";
export function legacyJoinAvatarFor(...ids: (BuiltInAvatarId | undefined)[]): BuiltInAvatarId {
  return ids.find((id) => id !== undefined && CLASSIC_ROOM_AVATAR_IDS.includes(id)) ?? "fox";
}
