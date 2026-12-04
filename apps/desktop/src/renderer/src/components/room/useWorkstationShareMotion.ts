import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { motionCurve } from "../../features/motion/motionSystem";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";

export type WorkstationShareRequest = { peerId: string };

const findWorkstation = (panel: HTMLElement, peerId: string) =>
  Array.from(
    panel
      .closest(".room-scene-column")
      ?.querySelectorAll<HTMLButtonElement>("[data-screen-share-peer]") ?? [],
  ).find((button) => button.dataset.screenSharePeer === peerId);

const findShareOrigin = (panel: HTMLElement, peerId: string) =>
  findWorkstation(panel, peerId) ??
  Array.from(
    panel
      .closest(".room-scene-column")
      ?.querySelectorAll<HTMLElement>("[data-screen-share-origin]") ?? [],
  ).find((screen) => screen.dataset.screenShareOrigin === peerId);

const restingFrame = { translate: "0px 0px", scale: "1", opacity: 1 };
const easing = `cubic-bezier(${motionCurve.spatial.join(",")})`;

export function useWorkstationShareMotion(
  panelRef: RefObject<HTMLDivElement | null>,
  peerId: string | undefined,
  isCollapsed: boolean,
) {
  const reducedMotion = usePrefersReducedMotion();
  const active = useRef<Animation | null>(null);
  const isReturning = useRef(false);

  const cancel = useCallback(() => {
    active.current?.cancel();
    active.current = null;
    isReturning.current = false;
  }, []);

  const play = useCallback(
    (opening: boolean, onFinish?: () => void) => {
      const panel = panelRef.current;
      if (!panel || !peerId || reducedMotion) {
        onFinish?.();
        return;
      }

      const from = getComputedStyle(panel);
      const interrupted = active.current
        ? { translate: from.translate, scale: from.scale, opacity: from.opacity }
        : undefined;
      cancel();
      const origin = findShareOrigin(panel, peerId)?.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      const dockedFrame =
        origin?.width && origin.height && bounds.width && bounds.height
          ? {
              translate: `${origin.x - bounds.x + (origin.width - bounds.width) / 2}px ${origin.y - bounds.y + (origin.height - bounds.height) / 2}px`,
              scale: `${origin.width / bounds.width} ${origin.height / bounds.height}`,
              opacity: 0.42,
            }
          : { translate: "0px 6px", scale: "0.975", opacity: 0 };

      const animation = panel.animate(
        opening
          ? [interrupted ?? dockedFrame, restingFrame]
          : [interrupted ?? restingFrame, dockedFrame],
        { duration: opening ? 470 : 330, easing, fill: "both" },
      );
      active.current = animation;
      isReturning.current = !opening;
      void animation.finished.then(
        () => {
          if (active.current !== animation) return;
          if (!opening) onFinish?.();
          // Keep the last frame until React applies visibility on the return path.
          else cancel();
        },
        () => {},
      );
    },
    [cancel, panelRef, peerId, reducedMotion],
  );

  useLayoutEffect(() => {
    if (peerId && !isCollapsed) play(true);
    else cancel();
    return cancel;
  }, [peerId, isCollapsed, play, cancel]);

  const keepOpen = useCallback(() => {
    if (isReturning.current) play(true);
  }, [play]);

  return {
    returnToDesk(onFinish: () => void) {
      if (!isReturning.current) play(false, onFinish);
    },
    keepOpen,
    focusWorkstation() {
      const panel = panelRef.current;
      const origin = panel && peerId ? findWorkstation(panel, peerId) : undefined;
      origin?.focus({ preventScroll: true });
      return document.activeElement === origin;
    },
  };
}
