import { useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { motionEase } from "../motion/motionSystem";

export function useRoomKnockMotion(
  islandRef: RefObject<HTMLDivElement | null>,
  knockPulse: number,
  paused: boolean,
): void {
  const lastPulse = useRef(0);
  useLayoutEffect(() => {
    if (lastPulse.current === knockPulse) return;
    lastPulse.current = knockPulse;
    if (paused || !islandRef.current || knockPulse <= 0) return;
    const context = gsap.context(() => {
      const timeline = gsap.timeline({ defaults: { overwrite: true } });
      timeline
        .fromTo(
          "[data-knock-wave]",
          { autoAlpha: 0.48, scale: 0.48 },
          { autoAlpha: 0, scale: 2.4, duration: 0.52, ease: motionEase.spatial },
          0,
        )
        .to(
          ".scene-workstation .scene-workstation-art-frame",
          {
            keyframes: [
              { x: -6, y: -4, rotation: -1.3, duration: 0.05 },
              { x: 6, y: 2.5, rotation: 1.45, duration: 0.06 },
              { x: -4, y: -2, rotation: -0.9, duration: 0.055 },
              { x: 3, y: 1, rotation: 0.5, duration: 0.055 },
              { x: 0, y: 0, rotation: 0, duration: 0.13 },
            ],
            transformOrigin: "50% 82%",
            ease: motionEase.feedback,
            stagger: { each: 0.03, from: "center" },
          },
          0.015,
        )
        .to(
          ".scene-workstation .scene-workstation-screen",
          {
            keyframes: [
              { filter: "brightness(1.34)", duration: 0.07 },
              { filter: "brightness(1.08)", duration: 0.08 },
              { filter: "brightness(1)", duration: 0.12 },
            ],
            stagger: { each: 0.022, from: "center" },
          },
          0.025,
        )
        .to(
          ".scene-workstation .scene-desk-shadow",
          {
            keyframes: [
              { scaleX: 1.16, opacity: 0.58, duration: 0.08 },
              { scaleX: 1, opacity: 1, duration: 0.18 },
            ],
            stagger: { each: 0.022, from: "center" },
          },
          0.03,
        )
        .to(
          "[data-gsap-character] .desk-animal",
          {
            keyframes: [
              { y: -5, rotation: -1.8, scale: 1.025, duration: 0.07 },
              { y: 1, rotation: 1.2, scale: 0.995, duration: 0.08 },
              { y: 0, rotation: 0, scale: 1, duration: 0.16 },
            ],
            transformOrigin: "50% 100%",
            stagger: { each: 0.028, from: "center" },
          },
          0.055,
        )
        .set(
          ".scene-workstation-art-frame, .scene-workstation-screen, .scene-desk-shadow, [data-gsap-character] .desk-animal",
          { clearProps: "transform,filter,opacity" },
        );
    }, islandRef);
    return () => context.revert();
  }, [islandRef, knockPulse, paused]);
}
