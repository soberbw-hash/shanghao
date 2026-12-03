import { useEffect } from "react";
import type { BuiltInAvatarId, RoomMember } from "@private-voice/shared";
import { getStableAvatarId } from "../../utils/profile";
import type { AvailabilityChoice } from "../room/memberAvailabilityController";
import restroomTissue from "../../assets/scenes/shanghao-room/restroom-tissue-v1.webp";
import restroomToilet from "../../assets/scenes/shanghao-room/restroom-toilet-v1.webp";

import capybaraDesk from "../../assets/avatars/desk-activities/capybara.webp";
import catDesk from "../../assets/avatars/desk-activities/cat.webp";
import corgiDesk from "../../assets/avatars/desk-activities/corgi.webp";
import duckDesk from "../../assets/avatars/desk-activities/duck.webp";
import foxDesk from "../../assets/avatars/desk-activities/fox.webp";
import otterDesk from "../../assets/avatars/desk-activities/otter.webp";
import owlDesk from "../../assets/avatars/desk-activities/owl.webp";
import pandaDesk from "../../assets/avatars/desk-activities/panda.webp";
import penguinDesk from "../../assets/avatars/desk-activities/penguin.webp";
import capybaraMeal from "../../assets/avatars/meal-bowls/capybara.webp";
import catMeal from "../../assets/avatars/meal-bowls/cat.webp";
import corgiMeal from "../../assets/avatars/meal-bowls/corgi.webp";
import duckMeal from "../../assets/avatars/meal-bowls/duck.webp";
import foxMeal from "../../assets/avatars/meal-bowls/fox.webp";
import otterMeal from "../../assets/avatars/meal-bowls/otter.webp";
import owlMeal from "../../assets/avatars/meal-bowls/owl.webp";
import pandaMeal from "../../assets/avatars/meal-bowls/panda.webp";
import penguinMeal from "../../assets/avatars/meal-bowls/penguin.webp";
import capybaraRestroom from "../../assets/avatars/restroom-poses/capybara.webp";
import catRestroom from "../../assets/avatars/restroom-poses/cat.webp";
import corgiRestroom from "../../assets/avatars/restroom-poses/corgi.webp";
import duckRestroom from "../../assets/avatars/restroom-poses/duck.webp";
import foxRestroom from "../../assets/avatars/restroom-poses/fox.webp";
import otterRestroom from "../../assets/avatars/restroom-poses/otter.webp";
import owlRestroom from "../../assets/avatars/restroom-poses/owl.webp";
import pandaRestroom from "../../assets/avatars/restroom-poses/panda.webp";
import penguinRestroom from "../../assets/avatars/restroom-poses/penguin.webp";

export { restroomTissue, restroomToilet };

const deskActivityArtByAvatar: Record<BuiltInAvatarId, string> = {
  capybara: capybaraDesk,
  cat: catDesk,
  corgi: corgiDesk,
  duck: duckDesk,
  fox: foxDesk,
  otter: otterDesk,
  owl: owlDesk,
  panda: pandaDesk,
  penguin: penguinDesk,
};
export const deskActivityArt = (avatar: BuiltInAvatarId) => deskActivityArtByAvatar[avatar];

const mealBowlArtByAvatar: Record<BuiltInAvatarId, string> = {
  capybara: capybaraMeal,
  cat: catMeal,
  corgi: corgiMeal,
  duck: duckMeal,
  fox: foxMeal,
  otter: otterMeal,
  owl: owlMeal,
  panda: pandaMeal,
  penguin: penguinMeal,
};
export const mealBowlArt = (avatar: BuiltInAvatarId) => mealBowlArtByAvatar[avatar];

const restroomPoseArtByAvatar: Record<BuiltInAvatarId, string> = {
  capybara: capybaraRestroom,
  cat: catRestroom,
  corgi: corgiRestroom,
  duck: duckRestroom,
  fox: foxRestroom,
  otter: otterRestroom,
  owl: owlRestroom,
  panda: pandaRestroom,
  penguin: penguinRestroom,
};
export const restroomPoseArt = (avatar: BuiltInAvatarId) => restroomPoseArtByAvatar[avatar];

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
