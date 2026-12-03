import { useCallback, useEffect, useRef, useState } from "react";
import { visualRuntimeController } from "../features/visual-runtime/VisualRuntimeController";

const ROOM_PREVIEW_IDLE_MS = 2 * 60 * 1_000;

export type SetRoomPreview<T> = (value: T | undefined, onExpire?: () => void) => void;

export function useRoomPreview<T>() {
  const [preview, setValue] = useState<T>();
  const pending = useRef<{ expiresAt: number; timer: number; onExpire?: () => void }>(undefined);

  const checkExpiry = useCallback(function checkExpiry() {
    const active = pending.current;
    if (!active) return;
    window.clearTimeout(active.timer);
    const remaining = active.expiresAt - Date.now();
    if (remaining > 0) {
      active.timer = window.setTimeout(checkExpiry, remaining);
      return;
    }
    pending.current = undefined;
    setValue(undefined);
    active.onExpire?.();
  }, []);

  const setPreview = useCallback<SetRoomPreview<T>>(
    (value, onExpire) => {
      if (pending.current) window.clearTimeout(pending.current.timer);
      pending.current =
        value === undefined
          ? undefined
          : {
              expiresAt: Date.now() + ROOM_PREVIEW_IDLE_MS,
              timer: window.setTimeout(checkExpiry, ROOM_PREVIEW_IDLE_MS),
              onExpire,
            };
      setValue(value);
    },
    [checkExpiry],
  );

  useEffect(() => {
    const unsubscribe = visualRuntimeController.subscribeVisibility((visible) => {
      if (visible) checkExpiry();
    });
    return () => {
      unsubscribe();
      if (pending.current) window.clearTimeout(pending.current.timer);
      pending.current = undefined;
    };
  }, [checkExpiry]);

  return { preview, setPreview };
}
