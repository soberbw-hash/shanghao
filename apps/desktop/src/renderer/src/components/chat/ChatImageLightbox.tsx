import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { gsap } from "gsap";
import { motionDuration, motionEase } from "../../features/motion/motionSystem";
import { preloadChatImage } from "../../features/chat/chatImagePreload";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { AppDialog, DialogPending } from "../base/AppDialog";
import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import "./ChatImageLightbox.css";

interface ChatImageLightboxProps {
  image: { dataUrl: string; fileName?: string; width?: number; height?: number };
  kind?: "image" | "avatar";
  index?: number;
  total?: number;
  direction?: -1 | 0 | 1;
  originElement: HTMLButtonElement | null;
  reduceMotion?: boolean;
  onNavigate?: (offset: -1 | 1) => void;
  onCopy?: (dataUrl: string) => void;
  onClosed: () => void;
}

const getSpatialTransform = (source: DOMRect, image: HTMLImageElement) => {
  const target = image.getBoundingClientRect();
  const aspect = image.naturalWidth / image.naturalHeight;
  const width = Math.min(target.width, target.height * aspect);
  const height = width / aspect;
  return {
    x: source.left + source.width / 2 - target.left - target.width / 2,
    y: source.top + source.height / 2 - target.top - target.height / 2,
    scale: Math.max(
      0.04,
      Math.min(source.width / Math.max(width, 1), source.height / Math.max(height, 1)),
    ),
  };
};

export function ChatImageLightbox({
  image,
  kind = "image",
  index = 0,
  total = 1,
  direction = 0,
  originElement,
  reduceMotion,
  onNavigate,
  onCopy,
  onClosed,
}: ChatImageLightboxProps) {
  const [open, setOpen] = useState(true);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const initialOriginRef = useRef(originElement);
  const didRevealImageRef = useRef(false);
  const [readyImageUrl, setReadyImageUrl] = useState<string>();
  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const reduced = usePrefersReducedMotion(reduceMotion);
  const isImageReady = readyImageUrl === image.dataUrl;
  const isImageFailed = failedImageUrl === image.dataUrl;
  const label = kind === "avatar" ? "头像预览" : "图片预览";
  const hasNavigation = total > 1 && Boolean(onNavigate);
  const aspect =
    image.width && image.width > 0 && image.height && image.height > 0
      ? image.width / image.height
      : kind === "avatar"
        ? 1
        : 1.5;

  useEffect(() => {
    void preloadChatImage(image.dataUrl);
  }, [image.dataUrl]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog || !hasNavigation || !onNavigate) return;

    let distance = 0;
    let previousWheelAt = -Infinity;
    let previousFlipAt = -Infinity;
    let previousDirection: -1 | 1 | undefined;
    const handleWheel = (event: WheelEvent) => {
      const mode = event.deltaMode;
      if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX))
        return;
      event.preventDefault();
      const now = performance.now();
      const direction = event.deltaY < 0 ? -1 : 1;
      if (now - previousWheelAt > 180 || Math.sign(distance) !== direction) distance = 0;
      previousWheelAt = now;
      if (direction === previousDirection && now - previousFlipAt < 120) return;
      const unit =
        mode === WheelEvent.DOM_DELTA_LINE
          ? 40
          : mode === WheelEvent.DOM_DELTA_PAGE
            ? dialog.clientHeight
            : 1;
      distance += event.deltaY * unit;
      if (Math.abs(distance) < 40) return;
      distance = 0;
      previousFlipAt = now;
      previousDirection = direction;
      onNavigate(direction);
    };
    dialog.addEventListener("wheel", handleWheel, { passive: false });
    return () => dialog.removeEventListener("wheel", handleWheel);
  }, [open, hasNavigation, onNavigate]);

  useLayoutEffect(() => {
    const element = imageRef.current;
    if (!open || !element || !isImageReady) return;
    const initialReveal = !didRevealImageRef.current;
    const origin = initialOriginRef.current;
    didRevealImageRef.current = true;
    if (reduced) {
      gsap.set(element, { opacity: 1, x: 0, y: 0, scale: 1 });
      return;
    }
    const source = initialReveal && origin?.isConnected ? origin.getBoundingClientRect() : null;
    const from = source
      ? { ...getSpatialTransform(source, element), opacity: 0.72 }
      : { x: direction * 20, y: 0, scale: 1, opacity: 0 };
    const reveal = gsap.fromTo(element, from, {
      x: 0,
      y: 0,
      scale: 1,
      opacity: 1,
      duration: initialReveal ? motionDuration.relaxed : motionDuration.normal,
      ease: motionEase.spatial,
    });
    return () => {
      reveal.kill();
    };
  }, [open, isImageReady, image.dataUrl, direction, reduced]);

  const markImageReady = (element: HTMLImageElement) => {
    const finish = () => {
      if (imageRef.current === element) setReadyImageUrl(image.dataUrl);
    };
    if (typeof element.decode !== "function") finish();
    else void element.decode().then(finish, finish);
  };

  const close = () => {
    setOpen(false);
  };

  return (
    <AppDialog
      open={open}
      dialogRef={dialogRef}
      onDismiss={close}
      onAfterDismiss={onClosed}
      dismissOnEmptySurface
      returnFocus={() => initialOriginRef.current?.focus({ preventScroll: true })}
      reduceMotion={reduced}
      className="chat-image-dialog"
      data-preview-kind={kind}
      style={{ "--preview-aspect": aspect } as CSSProperties}
      aria-label={label}
      onKeyDown={(event) => {
        if (!hasNavigation) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          onNavigate?.(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      {hasNavigation ? (
        <span className="sr-only" aria-live="polite">
          第 {index + 1} 张，共 {total} 张
        </span>
      ) : null}
      <div className="chat-image-preview-surface">
        <DialogCloseButton
          className="chat-image-preview-close"
          label={`关闭${label}`}
          onClick={close}
        />
        {isImageFailed ? (
          <div className="chat-image-preview-loading" role="alert">
            <strong>{kind === "avatar" ? "头像无法打开" : "图片无法打开"}</strong>
          </div>
        ) : !isImageReady ? (
          <div className="chat-image-preview-loading">
            <DialogPending label={kind === "avatar" ? "正在打开头像…" : "正在打开图片…"} />
          </div>
        ) : null}
        <img
          ref={imageRef}
          key={image.dataUrl}
          src={image.dataUrl}
          alt={image.fileName || label}
          width={image.width}
          height={image.height}
          decoding="async"
          style={{ opacity: 0 }}
          draggable={false}
          onLoad={(event) => markImageReady(event.currentTarget)}
          onError={() => setFailedImageUrl(image.dataUrl)}
          onContextMenu={(event) => {
            if (!onCopy) return;
            event.preventDefault();
            onCopy(image.dataUrl);
          }}
        />
      </div>
      {hasNavigation ? (
        <>
          <Button
            variant="secondary"
            className="chat-image-preview-nav is-previous"
            onClick={() => onNavigate?.(-1)}
            aria-label="查看上一张图片"
          >
            <ChevronLeft size={24} aria-hidden="true" />
          </Button>
          <Button
            variant="secondary"
            className="chat-image-preview-nav is-next"
            onClick={() => onNavigate?.(1)}
            aria-label="查看下一张图片"
          >
            <ChevronRight size={24} aria-hidden="true" />
          </Button>
        </>
      ) : null}
    </AppDialog>
  );
}
