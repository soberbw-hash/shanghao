import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { motionCurve, motionDuration } from "../../features/motion/motionSystem";

function calendarTransform(calendar: DOMRect, slip: DOMRect) {
  const x = calendar.x + calendar.width / 2 - (slip.x + slip.width / 2);
  const y = calendar.y + calendar.height / 2 - (slip.y + slip.height / 2);
  const scale = Math.min(calendar.width / slip.width, calendar.height / slip.height, 1);
  return `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
}

export function useAlmanacDialogMotion({
  open,
  visible,
  reduceMotion,
  origin,
  onDismiss,
}: {
  open: boolean;
  visible: boolean;
  reduceMotion: boolean;
  origin: RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const slip = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation>(undefined);
  const syncClosed = () => {
    const modal = dialog.current;
    if (!modal || modal.open || !open) return;
    animation.current?.cancel();
    animation.current = undefined;
    delete modal.dataset.closing;
    origin.current?.focus({ preventScroll: true });
    onDismiss();
  };
  const finishClose = () => {
    if (!dialog.current?.open) return;
    dialog.current.close();
    syncClosed();
  };
  const close = () => {
    const modal = dialog.current;
    const surface = slip.current;
    if (!modal?.open || modal.dataset.closing) return;
    if (!visible || !surface) {
      finishClose();
      return;
    }
    const style = getComputedStyle(surface);
    const start = { transform: style.transform, opacity: style.opacity };
    animation.current?.cancel();
    const target = origin.current?.getBoundingClientRect();
    modal.dataset.closing = "true";
    const next = surface.animate(
      [
        start,
        {
          transform:
            !reduceMotion && target?.width
              ? calendarTransform(target, surface.getBoundingClientRect())
              : "none",
          opacity: 0,
        },
      ],
      {
        duration: 1000 * (reduceMotion ? motionDuration.instant : motionDuration.normal),
        easing: `cubic-bezier(${motionCurve.move.join(",")})`,
        fill: "both",
      },
    );
    animation.current = next;
    next.onfinish = finishClose;
  };

  useLayoutEffect(() => {
    const modal = dialog.current;
    const surface = slip.current;
    if (!open || !modal || !surface || modal.open) return;
    modal.showModal();
    if (!visible) return;
    const target = origin.current?.getBoundingClientRect();
    animation.current = surface.animate(
      [
        {
          transform:
            !reduceMotion && target?.width
              ? calendarTransform(target, surface.getBoundingClientRect())
              : "none",
          opacity: reduceMotion ? 0 : 0.14,
        },
        { transform: "none", opacity: 1 },
      ],
      {
        duration: 1000 * (reduceMotion ? motionDuration.instant : motionDuration.slow),
        easing: `cubic-bezier(${motionCurve.enter.join(",")})`,
        fill: "both",
      },
    );
    const entrance = animation.current;
    entrance.onfinish = () => {
      if (animation.current !== entrance) return;
      entrance.cancel();
      animation.current = undefined;
    };
  }, [open, origin, reduceMotion, visible]);

  useEffect(() => {
    if (!visible) animation.current?.finish();
  }, [visible]);
  useEffect(() => () => animation.current?.cancel(), []);
  return { dialog, slip, close, syncClosed };
}
