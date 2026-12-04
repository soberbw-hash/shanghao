import type { CharacterMotionPoint, CharacterMotionRoute } from "./characterMotion";

export type CharacterMotionPhase =
  | "entering"
  | "standing-up"
  | "walking"
  | "approaching"
  | "turning"
  | "sitting"
  | "idle"
  | "away-idle"
  | "leaving";

// Character timings are intentionally separate from generic panel tokens. They
// preserve the existing scene rhythm while keeping phase transitions out of UI components.
export const characterMotionTiming = {
  chatBubbleSeconds: 0.18,
  routeOpacitySeconds: 0.32,
  exitOpacitySeconds: 0.28,
  landingPhysicalMs: 132,
  landingSoftMs: 108,
  standMs: 190,
  sitMs: 260,
} as const;

const sceneXFor = (left: number): string => `${left}cqw`;
const sceneYFor = (top: number): string => `${top}cqh`;

export const sceneTransform = (left: number, top: number): string =>
  `translate3d(${sceneXFor(left)}, ${sceneYFor(top)}, 0)`;

const CHARACTER_START_EASE = [0.35, 0, 0.65, 0.65] as const;
const CHARACTER_STOP_EASE = [0.35, 0.35, 0.65, 1] as const;
const CHARACTER_SHORT_EASE = [0.45, 0, 0.55, 1] as const;

const routeEasesFor = (pointCount: number, preserveVelocity = false) => {
  const segmentCount = Math.max(1, pointCount - 1);
  if (segmentCount === 1) {
    return [preserveVelocity ? CHARACTER_STOP_EASE : CHARACTER_SHORT_EASE];
  }
  return Array.from({ length: segmentCount }, (_, index) => {
    if (index === 0) return preserveVelocity ? ("linear" as const) : CHARACTER_START_EASE;
    if (index === segmentCount - 1) return CHARACTER_STOP_EASE;
    return "linear" as const;
  });
};

const easingToCss = (ease: string | readonly number[]): string =>
  typeof ease === "string" ? ease : `cubic-bezier(${ease.join(", ")})`;

/**
 * Transform-only Web Animations keyframes stay on Chromium's compositor even
 * when React, signaling or audio work briefly occupies the renderer thread.
 */
export const characterRouteKeyframes = (
  route: CharacterMotionRoute,
  preserveVelocity = false,
): Keyframe[] => {
  const eases = routeEasesFor(route.points.length, preserveVelocity);
  return route.points.map((point, index) => ({
    transform: sceneTransform(point.left, point.top),
    offset: route.times[index],
    ...(index < route.points.length - 1 ? { easing: easingToCss(eases[index]!) } : {}),
  }));
};

/** Read the current compositor translation only when a route is interrupted. */
export const readRenderedScenePosition = (
  element: HTMLElement,
  fallback: CharacterMotionPoint,
): CharacterMotionPoint => {
  // cqw/cqh use the query container's untransformed content box, not its
  // viewport bounding rectangle (which includes scene/page scale transforms).
  let container = element.parentElement;
  while (container && window.getComputedStyle(container).containerType !== "size") {
    container = container.parentElement;
  }
  if (!container) return fallback;
  const style = window.getComputedStyle(container);
  const width =
    container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const height =
    container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  if (width <= 0 || height <= 0) return fallback;

  try {
    const transform = window.getComputedStyle(element).transform;
    if (!transform || transform === "none") return fallback;
    const matrix = new DOMMatrixReadOnly(transform);
    const left = (matrix.m41 / width) * 100;
    const top = (matrix.m42 / height) * 100;
    return Number.isFinite(left) && Number.isFinite(top) ? { left, top } : fallback;
  } catch {
    return fallback;
  }
};

export const routeAnimation = (route: CharacterMotionRoute, preserveVelocity = false) => ({
  x: route.points.map((point) => sceneXFor(point.left)),
  y: route.points.map((point) => sceneYFor(point.top)),
  transition: {
    duration: route.duration,
    times: route.times,
    ease: routeEasesFor(route.points.length, preserveVelocity),
  },
});

export const scenePosition = (left: number, top: number) => ({
  x: sceneXFor(left),
  y: sceneYFor(top),
});

export const readSceneUnit = (value: unknown, fallback: number): number => {
  if (typeof value !== "string") return fallback;
  if (!value.endsWith("cqw") && !value.endsWith("cqh")) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const waitForMotionPhase = (durationMs: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, durationMs));

const seatPoseAnimations = (element: HTMLElement): CSSAnimation[] =>
  element
    .getAnimations({ subtree: true })
    .filter(
      (animation): animation is CSSAnimation =>
        animation instanceof CSSAnimation && animation.animationName.startsWith("seat-"),
    );

export const readSeatMotionProgress = (element: HTMLElement): number | undefined =>
  seatPoseAnimations(element)
    .find((animation) => animation.animationName === "seat-body-settle")
    ?.effect?.getComputedTiming().progress ?? undefined;

export const seekReversedSeatMotion = (
  element: HTMLElement,
  progress: number,
  durationMs: number,
): void => {
  const time = (1 - progress) * durationMs;
  for (const animation of seatPoseAnimations(element)) animation.currentTime = time;
};

export const waitForSeatMotion = (
  element: HTMLElement,
  durationMs: number,
  signal: AbortSignal,
): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      window.clearTimeout(deadline);
      element.removeEventListener("animationend", onEnd);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const onEnd = (event: AnimationEvent) => {
      if (event.animationName === "seat-body-settle") finish();
    };
    // Backgrounded or unsupported renderers can drop animationend.
    const deadline = window.setTimeout(finish, durationMs + 100);
    element.addEventListener("animationend", onEnd);
    signal.addEventListener("abort", finish, { once: true });
  });
