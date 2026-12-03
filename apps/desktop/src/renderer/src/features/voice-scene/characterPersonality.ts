import type { BuiltInAvatarId } from "@private-voice/shared";

import type { CharacterMotionRoute, CharacterRouteKind } from "./characterMotion";

export type CharacterIdleAction =
  "none" | "blink" | "ear" | "look" | "stretch" | "yawn" | "sip" | "type";

export interface CharacterPersonality {
  walkSpeedMultiplier: number;
  runSpeedMultiplier: number;
  strideMultiplier: number;
  landingSpring: "soft" | "physical";
  turnPauseMs: number;
  mealCycleMs: number;
  idleWeights: {
    blink: number;
    ear: number;
    look: number;
    stretch: number;
    yawn: number;
    sip: number;
    type: number;
  };
  arrivalAction: "glance-back" | "soft-settle" | "small-bounce" | "weighted-settle" | "ear-shake";
  greetingStyle: "quick" | "gentle" | "bouncy" | "calm" | "eager";
  seating?: { brakeMs: number; plantMs: number; turnMs: number; sitMs: number; standMs: number };
}

const CHARACTER_PERSONALITIES: Record<BuiltInAvatarId, CharacterPersonality> = {
  fox: {
    walkSpeedMultiplier: 1.06,
    runSpeedMultiplier: 1.1,
    strideMultiplier: 1.05,
    landingSpring: "soft",
    turnPauseMs: 75,
    mealCycleMs: 6_900,
    idleWeights: { blink: 5, ear: 2, look: 4, stretch: 2, yawn: 1, sip: 2, type: 3 },
    arrivalAction: "glance-back",
    greetingStyle: "quick",
  },
  cat: {
    walkSpeedMultiplier: 1,
    runSpeedMultiplier: 1.02,
    strideMultiplier: 0.98,
    landingSpring: "soft",
    turnPauseMs: 105,
    mealCycleMs: 7_400,
    idleWeights: { blink: 6, ear: 3, look: 4, stretch: 3, yawn: 2, sip: 2, type: 2 },
    arrivalAction: "soft-settle",
    greetingStyle: "gentle",
  },
  duck: {
    walkSpeedMultiplier: 0.94,
    runSpeedMultiplier: 0.98,
    strideMultiplier: 1.08,
    landingSpring: "soft",
    turnPauseMs: 145,
    mealCycleMs: 5_600,
    idleWeights: { blink: 4, ear: 1, look: 3, stretch: 2, yawn: 2, sip: 4, type: 2 },
    arrivalAction: "small-bounce",
    greetingStyle: "bouncy",
  },
  panda: {
    walkSpeedMultiplier: 0.88,
    runSpeedMultiplier: 0.92,
    strideMultiplier: 0.92,
    landingSpring: "physical",
    turnPauseMs: 155,
    mealCycleMs: 8_300,
    idleWeights: { blink: 4, ear: 2, look: 3, stretch: 4, yawn: 3, sip: 3, type: 1 },
    arrivalAction: "weighted-settle",
    greetingStyle: "calm",
    seating: { brakeMs: 165, plantMs: 120, turnMs: 130, sitMs: 160, standMs: 175 },
  },
  corgi: {
    walkSpeedMultiplier: 1.1,
    runSpeedMultiplier: 1.15,
    strideMultiplier: 1.12,
    landingSpring: "soft",
    turnPauseMs: 70,
    mealCycleMs: 6_400,
    idleWeights: { blink: 5, ear: 5, look: 3, stretch: 2, yawn: 1, sip: 1, type: 3 },
    arrivalAction: "ear-shake",
    greetingStyle: "eager",
    seating: { brakeMs: 135, plantMs: 70, turnMs: 100, sitMs: 115, standMs: 125 },
  },
  capybara: {
    walkSpeedMultiplier: 0.81,
    runSpeedMultiplier: 0.85,
    strideMultiplier: 0.78,
    landingSpring: "physical",
    turnPauseMs: 155,
    mealCycleMs: 9_200,
    idleWeights: { blink: 0, ear: 3, look: 6, stretch: 2, yawn: 2, sip: 1, type: 1 },
    arrivalAction: "weighted-settle",
    greetingStyle: "calm",
    seating: { brakeMs: 185, plantMs: 130, turnMs: 145, sitMs: 175, standMs: 190 },
  },
  penguin: {
    walkSpeedMultiplier: 0.9,
    runSpeedMultiplier: 0.93,
    strideMultiplier: 1.08,
    landingSpring: "soft",
    turnPauseMs: 120,
    mealCycleMs: 6_800,
    idleWeights: { blink: 0, ear: 0, look: 4, stretch: 5, yawn: 1, sip: 2, type: 1 },
    arrivalAction: "small-bounce",
    greetingStyle: "bouncy",
    seating: { brakeMs: 150, plantMs: 95, turnMs: 120, sitMs: 145, standMs: 155 },
  },
  otter: {
    walkSpeedMultiplier: 1.03,
    runSpeedMultiplier: 1.08,
    strideMultiplier: 1.04,
    landingSpring: "soft",
    turnPauseMs: 95,
    mealCycleMs: 7_600,
    idleWeights: { blink: 0, ear: 2, look: 5, stretch: 3, yawn: 1, sip: 4, type: 2 },
    arrivalAction: "glance-back",
    greetingStyle: "eager",
    seating: { brakeMs: 135, plantMs: 80, turnMs: 115, sitMs: 145, standMs: 135 },
  },
  owl: {
    walkSpeedMultiplier: 0.86,
    runSpeedMultiplier: 0.94,
    strideMultiplier: 0.91,
    landingSpring: "soft",
    turnPauseMs: 145,
    mealCycleMs: 8_000,
    idleWeights: { blink: 0, ear: 0, look: 8, stretch: 2, yawn: 2, sip: 1, type: 1 },
    arrivalAction: "glance-back",
    greetingStyle: "calm",
    seating: { brakeMs: 145, plantMs: 95, turnMs: 145, sitMs: 150, standMs: 150 },
  },
};

export const getCharacterPersonality = (avatarId: BuiltInAvatarId): CharacterPersonality =>
  CHARACTER_PERSONALITIES[avatarId] ?? CHARACTER_PERSONALITIES.fox;

export const applyCharacterPersonality = (
  route: CharacterMotionRoute,
  kind: CharacterRouteKind,
  personality: CharacterPersonality,
): CharacterMotionRoute => {
  const speedMultiplier =
    kind === "enter" || kind === "exit"
      ? personality.runSpeedMultiplier
      : personality.walkSpeedMultiplier;
  return {
    ...route,
    duration: route.duration / speedMultiplier,
    strideDurationMs: Math.round(route.strideDurationMs / personality.strideMultiplier),
  };
};

export const weightedIdleActions = (
  personality: CharacterPersonality,
): Array<Exclude<CharacterIdleAction, "none">> =>
  Object.entries(personality.idleWeights).flatMap(([action, weight]) =>
    Array.from({ length: weight }, () => action as Exclude<CharacterIdleAction, "none">),
  );
