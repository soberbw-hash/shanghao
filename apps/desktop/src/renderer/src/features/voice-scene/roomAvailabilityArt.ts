import { useEffect } from "react";
import type { RoomMember } from "@private-voice/shared";
import { getStableAvatarId } from "../../utils/profile";
import type { BuiltInAvatarId } from "@private-voice/shared";
import type { AvailabilityChoice } from "../room/memberAvailabilityController";
import restroomTissue from "../../assets/scenes/shanghao-room/restroom-tissue-v1.webp";
import restroomToilet from "../../assets/scenes/shanghao-room/restroom-toilet-v1.webp";

const art = import.meta.glob(
  "../../assets/avatars/{desk-activities,meal-bowls,restroom-poses}/*.webp",
  {
    eager: true,
    import: "default",
  },
) as Record<string, string | undefined>;

export { restroomTissue, restroomToilet };
export const deskActivityArt = (avatar: BuiltInAvatarId) =>
  art[`../../assets/avatars/desk-activities/${avatar}.webp`];
export const mealBowlArt = (avatar: BuiltInAvatarId) =>
  art[`../../assets/avatars/meal-bowls/${avatar}.webp`];
export const restroomPoseArt = (avatar: BuiltInAvatarId) =>
  art[`../../assets/avatars/restroom-poses/${avatar}.webp`];

export function availabilityArt(avatar: BuiltInAvatarId, status?: AvailabilityChoice) {
  if (status === "restroom") return [restroomPoseArt(avatar), restroomToilet, restroomTissue];
  if (status === "eating") return [deskActivityArt(avatar), mealBowlArt(avatar)];
  if (status === "phone") return [deskActivityArt(avatar)];
  return [];
}

// Retain one decoded image per activity texture used in the renderer. A failed asset
// settles to the existing idle fallback and cannot block status text forever.
const decoded = new Map<string, HTMLImageElement | undefined>();
const requests = new Map<string, Promise<void>>();
export const isAvailabilityImageReady = (src?: string) => Boolean(src && decoded.get(src));
export const isAvailabilityArtSettled = (src: string) => decoded.has(src);

export function decodeAvailabilityArt(src: string): Promise<void> {
  if (decoded.has(src)) return Promise.resolve();
  const existing = requests.get(src);
  if (existing) return existing;
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  const request = image
    .decode()
    .then(
      () => {
        decoded.set(src, image);
      },
      () => {
        decoded.set(src, undefined);
      },
    )
    .finally(() => requests.delete(src));
  requests.set(src, request);
  return request;
}
export function useAvailabilityArtWarmup(localMember: RoomMember | undefined, visible: boolean) {
  const localAvatar = localMember && getStableAvatarId(localMember.id, localMember.avatarId);
  useEffect(() => {
    if (!localAvatar || !visible) return;
    const warm = () => {
      for (const asset of [
        ...availabilityArt(localAvatar, "eating"),
        ...availabilityArt(localAvatar, "restroom"),
      ]) {
        if (asset) void decodeAvailabilityArt(asset);
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(warm);
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(warm, 250);
    return () => window.clearTimeout(timer);
  }, [localAvatar, visible]);
}
