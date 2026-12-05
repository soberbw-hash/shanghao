import { useLayoutEffect, useRef, type RefObject } from "react";
import type { BuiltInAvatarId } from "@private-voice/shared";
import { visualRuntimeController } from "../visual-runtime/VisualRuntimeController";

import { poseTransform } from "./walkingPoseAlignment";

export const RUN_CYCLE_FRAME_COUNT = 16;

// Alternate even/odd poses; each strip jumps ONLY when its opacity is zero.
// The two opacity curves interpolate on the compositor at the display rate.
const stripFrames = (avatarId: BuiltInAvatarId, layer: number): Keyframe[] => {
  const frames: Keyframe[] = [
    { transform: poseTransform(avatarId, layer), offset: 0, easing: "steps(1, end)" },
  ];
  for (let frame = 2 + layer; frame < RUN_CYCLE_FRAME_COUNT; frame += 2) {
    frames.push({
      transform: poseTransform(avatarId, frame),
      offset: (frame - 1) / RUN_CYCLE_FRAME_COUNT,
      easing: "steps(1, end)",
    });
  }
  if (layer === 0) frames.push({ transform: poseTransform(avatarId, 0), offset: 15 / 16 });
  frames.push({ transform: poseTransform(avatarId, layer), offset: 1 });
  return frames;
};

export const useWalkingCycleMotion = (
  root: RefObject<HTMLSpanElement | null>,
  avatarId: BuiltInAvatarId,
  enabled: boolean,
  durationMs: number,
  paused = false,
): void => {
  const previousPhase = useRef<{ avatarId: BuiltInAvatarId; value: number } | undefined>(undefined);
  const playbackRef = useRef<((visible: boolean) => void) | undefined>(undefined);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  useLayoutEffect(() => {
    const layers = root.current?.querySelectorAll<HTMLElement>(".walking-animal-pose");
    if (!enabled || !layers || layers.length !== 2) return;
    const animations: Animation[] = [];
    const timing = { duration: durationMs, iterations: Infinity, easing: "linear" };
    try {
      layers.forEach((layer, index) => {
        const strip = layer.querySelector<HTMLImageElement>("img");
        if (!strip) return;
        animations.push(strip.animate(stripFrames(avatarId, index), timing));
        animations.push(
          layer.animate(
            Array.from({ length: 17 }, (_, frame) => ({
              opacity: (frame + index) % 2 === 0 ? 1 : 0,
              offset: frame / 16,
            })),
            timing,
          ),
        );
      });
      // Use one timeline origin so texture changes and blending cannot drift.
      const startTime = document.timeline.currentTime;
      const phase = previousPhase.current?.avatarId === avatarId ? previousPhase.current.value : 0;
      if (typeof startTime === "number")
        animations.forEach((animation) => {
          animation.startTime = startTime - phase * durationMs;
        });
    } catch {
      animations.forEach((animation) => animation.cancel());
      return; // CSS keeps the first decoded pose visible on unsupported engines.
    }
    const syncPlayback = (visible: boolean) => {
      animations.forEach((animation) =>
        visible && !pausedRef.current ? animation.play() : animation.pause(),
      );
    };
    playbackRef.current = syncPlayback;
    const unsubscribe = visualRuntimeController.subscribeVisibility(syncPlayback);
    return () => {
      unsubscribe();
      playbackRef.current = undefined;
      const currentTime = animations[0]?.currentTime;
      if (typeof currentTime === "number")
        previousPhase.current = { avatarId, value: (currentTime % durationMs) / durationMs };
      animations.forEach((animation) => animation.cancel());
    };
  }, [root, avatarId, enabled, durationMs]);

  useLayoutEffect(() => {
    playbackRef.current?.(visualRuntimeController.isVisible());
  }, [paused]);
};
