import type { BuiltInAvatarId } from "../types/settings.types";

export const CLASSIC_ROOM_AVATAR_IDS: readonly BuiltInAvatarId[] = [
  "fox",
  "cat",
  "duck",
  "panda",
  "corgi",
];
export const LEGACY_ROOM_AVATAR_IDS: readonly BuiltInAvatarId[] = [
  ...CLASSIC_ROOM_AVATAR_IDS,
  "capybara",
];
export const BUILT_IN_AVATAR_IDS: BuiltInAvatarId[] = [
  ...LEGACY_ROOM_AVATAR_IDS,
  "penguin",
  "otter",
  "owl",
];

export const isBuiltInAvatarId = (value: unknown): value is BuiltInAvatarId =>
  typeof value === "string" && BUILT_IN_AVATAR_IDS.includes(value as BuiltInAvatarId);
