import type { AccountAvatarPresetId } from "./account-avatars";
import portraits from "./temporary-avatar-portraits.json";

// Pre-encoded 128px copies of the bundled account portraits.
// Temporary-room v1 carries these bytes so older readers can show the selected portrait.
const portraitById: Readonly<Record<string, string | undefined>> = portraits;
const idByPortrait = new Map(
  Object.entries(portraits).map(([id, portrait]) => [portrait, id as AccountAvatarPresetId]),
);

export const temporaryAvatarPortrait = (id: AccountAvatarPresetId): string | undefined =>
  Object.hasOwn(portraitById, id) ? portraitById[id] : undefined;

export const temporaryAvatarPresetId = (portrait?: string): AccountAvatarPresetId | undefined =>
  portrait === undefined ? undefined : idByPortrait.get(portrait);
