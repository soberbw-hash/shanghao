import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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
  originElement: HTMLButtonElement | null;
  reduceMotion?: boolean;
  onNavigate?: (offset: -1 | 1) => void;
  onCopy?: (dataUrl: string) => void;
  onClosed: () => void;
}

function DecodedPreview({
  image,
  kind,
  onCopy,
}: Pick<ChatImageLightboxProps, "image" | "kind" | "onCopy">) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const isAvatar = kind === "avatar";
  return (
    <>
      {status === "failed" ? (
        <div className="chat-image-preview-loading" role="alert">
          <strong>{isAvatar ? "头像无法打开" : "图片无法打开"}</strong>
        </div>
      ) : status === "loading" ? (
        <div className="chat-image-preview-loading">
          <DialogPending label={isAvatar ? "正在打开头像…" : "正在打开图片…"} />
        </div>
      ) : null}
      <img
        src={image.dataUrl}
        alt={image.fileName || (isAvatar ? "头像预览" : "图片预览")}
        width={image.width}
        height={image.height}
        decoding="async"
        data-decoded={status === "ready" || undefined}
        className={status === "ready" ? "app-dialog-reveal" : undefined}
        draggable={false}
        onLoad={({ currentTarget: element }) => {
          void element.decode().then(
            () => {
              if (element.isConnected) setStatus("ready");
            },
            () => {
              if (element.isConnected) setStatus("failed");
            },
          );
        }}
        onError={() => setStatus("failed")}
        onContextMenu={(event) => {
          if (!onCopy) return;
          event.preventDefault();
          onCopy(image.dataUrl);
        }}
      />
    </>
  );
}

export function ChatImageLightbox({
  image,
  kind = "image",
  index = 0,
  total = 1,
  originElement,
  reduceMotion,
  onNavigate,
  onCopy,
  onClosed,
}: ChatImageLightboxProps) {
  const [open, setOpen] = useState(true);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialOriginRef = useRef(originElement);
  const reduced = usePrefersReducedMotion(reduceMotion);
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
        <DecodedPreview key={image.dataUrl} image={image} kind={kind} onCopy={onCopy} />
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
