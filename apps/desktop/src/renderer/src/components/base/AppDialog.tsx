import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type RefObject,
} from "react";
import { LoaderCircle } from "lucide-react";
import { APPLE_MOTION_DURATION } from "@private-voice/shared";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useVisualVisibility } from "../../hooks/useVisualVisibility";
import "./AppDialog.css";

type Props = Omit<ComponentProps<"dialog">, "ref" | "open" | "onClose" | "onCancel"> & {
  open: boolean;
  onDismiss: () => void;
  onAfterDismiss?: () => void;
  dismissible?: boolean;
  dismissOnBackdrop?: boolean;
  dismissOnEmptySurface?: boolean;
  reduceMotion?: boolean;
  returnFocus?: () => void;
  dialogRef?: RefObject<HTMLDialogElement | null>;
};

export function AppDialog({
  open,
  onDismiss,
  onAfterDismiss,
  dismissible = true,
  dismissOnBackdrop = true,
  dismissOnEmptySurface = false,
  reduceMotion,
  returnFocus,
  dialogRef,
  children,
  className,
  ...props
}: Props) {
  const ownRef = useRef<HTMLDialogElement>(null);
  const dialog = dialogRef ?? ownRef;
  const presentation = { children, className, props };
  const latestPresentation = useRef(presentation);
  const latestFocus = useRef(returnFocus);
  const latestAfterDismiss = useRef(onAfterDismiss);
  const pressedBackdrop = useRef(false);
  const [retained, setRetained] = useState(false);
  const visible = useVisualVisibility();
  const systemReduceMotion = usePrefersReducedMotion();
  const reduced = reduceMotion || systemReduceMotion;

  useLayoutEffect(() => {
    if (open) latestPresentation.current = presentation;
    latestFocus.current = returnFocus;
    latestAfterDismiss.current = onAfterDismiss;
  });

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    pressedBackdrop.current = false;
    if (open) {
      if (!element.open) element.showModal();
      setRetained(true);
      return;
    }
    const finish = () => {
      if (!element.open) return;
      element.close();
      setRetained(false);
      latestFocus.current?.();
      latestAfterDismiss.current?.();
    };
    if (!visible) {
      finish();
      return;
    }
    // Keep the native top layer and the last visible content until the scrim fades.
    const duration = reduced ? APPLE_MOTION_DURATION.instant : APPLE_MOTION_DURATION.normal;
    let current = true;
    const finishCurrent = () => {
      if (current) finish();
    };
    const fades = element
      .getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation instanceof CSSTransition &&
          animation.transitionProperty === "opacity" &&
          animation.effect instanceof KeyframeEffect &&
          animation.effect.target === element,
      );
    if (fades.length) {
      // The same frame starts the card and the backdrop, even if a paint is delayed.
      const frameTime = document.timeline.currentTime;
      if (frameTime !== null) {
        for (const fade of fades) {
          if (fade.startTime === null) fade.startTime = frameTime;
        }
      }
      void Promise.allSettled(fades.map((fade) => fade.finished)).then(finishCurrent);
    }
    const timer = window.setTimeout(finishCurrent, duration * 1000 + 160);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [dialog, open, reduced, visible]);

  if (!open && !retained) return null;
  const shown = open ? presentation : latestPresentation.current;

  const isBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return false;
    if (dismissOnEmptySurface) return true;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    return (
      event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
    );
  };

  return (
    <dialog
      {...shown.props}
      ref={dialog}
      className={`app-dialog app-dialog-card ${shown.className ?? ""}`}
      data-closing={!open || undefined}
      data-reduced-motion={reduced || undefined}
      data-visual-paused={!visible || undefined}
      onKeyDownCapture={(event) => {
        if (open) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClickCapture={(event) => {
        if (open) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onCancel={(event) => {
        // A nested native dialog can bubble a React cancel event.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (open && dismissible) onDismiss();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = isBackdrop(event);
      }}
      onClick={(event) => {
        if (
          pressedBackdrop.current &&
          isBackdrop(event) &&
          open &&
          dismissible &&
          dismissOnBackdrop
        )
          onDismiss();
        pressedBackdrop.current = false;
      }}
    >
      {shown.children}
    </dialog>
  );
}

export function DialogPending({ label }: { label: string }) {
  return (
    <div className="app-dialog-pending" role="status">
      <LoaderCircle className="app-dialog-spinner" size={25} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
