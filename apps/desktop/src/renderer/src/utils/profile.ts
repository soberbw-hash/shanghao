import { BUILT_IN_AVATAR_IDS, type BuiltInAvatarId } from "@private-voice/shared";

import catAvatar from "../assets/avatars/cat-scene.png";
import corgiAvatar from "../assets/avatars/corgi-scene.png";
import duckAvatar from "../assets/avatars/duck-scene.png";
import foxAvatar from "../assets/avatars/fox-scene.png";
import pandaAvatar from "../assets/avatars/panda-scene.png";
import capybaraAvatar from "../assets/avatars/capybara-scene.webp";
import penguinAvatar from "../assets/avatars/penguin-scene.webp";
import otterAvatar from "../assets/avatars/otter-scene.webp";
import owlAvatar from "../assets/avatars/owl-scene.webp";

export const avatarOptions: Array<{ id: BuiltInAvatarId; label: string; src: string }> = [
  { id: "fox", label: "狐狸", src: foxAvatar },
  { id: "cat", label: "猫", src: catAvatar },
  { id: "duck", label: "鸭子", src: duckAvatar },
  { id: "panda", label: "熊猫", src: pandaAvatar },
  { id: "corgi", label: "柯基", src: corgiAvatar },
  { id: "capybara", label: "水豚", src: capybaraAvatar },
  { id: "penguin", label: "小企鹅", src: penguinAvatar },
  { id: "otter", label: "小海獭", src: otterAvatar },
  { id: "owl", label: "小猫头鹰", src: owlAvatar },
];

export const getAvatarSrc = (avatarId?: BuiltInAvatarId): string =>
  avatarOptions.find((avatar) => avatar.id === avatarId)?.src ?? foxAvatar;

export const getAvatarEmoji = (avatarId?: BuiltInAvatarId): string => {
  const emojis: Record<BuiltInAvatarId, string> = {
    fox: "🦊",
    cat: "🐱",
    duck: "🐤",
    panda: "🐼",
    corgi: "🐶",
    capybara: "🦫",
    penguin: "🐧",
    otter: "🦦",
    owl: "🦉",
  };
  return emojis[avatarId ?? "fox"] ?? emojis.fox;
};

export const getStableAvatarId = (peerId: string, avatarId?: BuiltInAvatarId): BuiltInAvatarId => {
  if (avatarId && BUILT_IN_AVATAR_IDS.includes(avatarId)) return avatarId;
  const hash = [...peerId].reduce(
    (value, character) => (value * 31 + character.charCodeAt(0)) >>> 0,
    0,
  );
  return BUILT_IN_AVATAR_IDS[hash % BUILT_IN_AVATAR_IDS.length] ?? "fox";
};

export const getAvatarFaceStyle = (avatarId?: BuiltInAvatarId) => {
  const origins: Record<BuiltInAvatarId, string> = {
    fox: "50% 30%",
    cat: "50% 29%",
    duck: "50% 31%",
    panda: "50% 30%",
    corgi: "50% 30%",
    capybara: "53% 31%",
    penguin: "50% 30%",
    otter: "50% 29%",
    owl: "50% 29%",
  };
  return {
    width: "100%",
    height: "100%",
    objectFit: "cover" as const,
    transform: "scale(2.05)",
    transformOrigin: origins[avatarId ?? "fox"],
  };
};

export const randomAvatarId = (): BuiltInAvatarId =>
  BUILT_IN_AVATAR_IDS[Math.floor(Math.random() * BUILT_IN_AVATAR_IDS.length)] ?? "fox";
