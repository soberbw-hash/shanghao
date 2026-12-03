import { useLayoutEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { motionCurve, motionDuration } from "../motion/motionSystem";

export function useSettingsContentTransition(
  section: string,
  contentSelector: string,
  isActive = true,
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const previousSection = useRef(section);
  const reduceMotion = usePrefersReducedMotion();

  useLayoutEffect(() => {
    const changed = previousSection.current !== section;
    previousSection.current = section;
    if (!changed || !isActive || reduceMotion) return;
    const content = viewportRef.current?.querySelector<HTMLElement>(contentSelector);
    if (!content) return;

    const motion = content.animate([{ opacity: 0.82 }, { opacity: 1 }], {
      duration: motionDuration.compact * 1_000,
      easing: `cubic-bezier(${motionCurve.enter.join(", ")})`,
    });
    return () => motion.cancel();
  }, [contentSelector, isActive, reduceMotion, section]);

  return viewportRef;
}
