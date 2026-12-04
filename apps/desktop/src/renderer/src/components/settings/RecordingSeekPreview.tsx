import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { RecordingMarker, VoiceMemoryTranscriptSegment } from "@private-voice/shared";
import "./RecordingSeekPreview.css";

const emptyTranscript: readonly VoiceMemoryTranscriptSegment[] = [];

const nearestLine = (segments: readonly VoiceMemoryTranscriptSegment[], targetMs: number) => {
  let low = 0;
  let high = segments.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (segments[middle]!.startMs <= targetMs) low = middle + 1;
    else high = middle;
  }
  const before = segments[low - 1];
  const after = segments[low];
  const distanceBefore = before ? Math.max(0, targetMs - before.endMs) : Infinity;
  const distanceAfter = after ? after.startMs - targetMs : Infinity;
  if (Math.min(distanceBefore, distanceAfter) > 2_500) return undefined;
  return distanceBefore <= distanceAfter ? before : after;
};

const readPointerTime = (event: PointerEvent<HTMLInputElement>, duration: number) => {
  const track = event.currentTarget.getBoundingClientRect();
  const proportion = (event.clientX - track.left - 8) / Math.max(1, track.width - 16);
  return Math.min(duration, Math.max(0, Math.round(proportion * duration * 10) / 10));
};

export function RecordingSeekPreview({
  duration,
  currentTime,
  markers,
  transcript = emptyTranscript,
  speakerNames,
  onSeek,
  formatTime,
}: {
  duration: number;
  currentTime: number;
  markers: readonly RecordingMarker[];
  transcript?: readonly VoiceMemoryTranscriptSegment[];
  speakerNames?: ReadonlyMap<string, string>;
  onSeek: (offsetMs: number) => void;
  formatTime: (seconds: number) => string;
}) {
  const pointer = useRef<number | null>(null);
  const [preview, setPreview] = useState<number>();
  const segments = useMemo(
    () => transcript.filter((line) => line.text.trim()).sort((a, b) => a.startMs - b.startMs),
    [transcript],
  );
  const targetMs = (preview ?? 0) * 1000;
  const line = preview === undefined ? undefined : nearestLine(segments, targetMs);
  const speaker =
    line && (speakerNames?.get(line.speakerId) || line.nickname || line.displayNameSnapshot);
  const marker =
    preview === undefined
      ? undefined
      : markers.find((item) => Math.abs(item.offsetMs - targetMs) < 600);
  const value = Math.min(duration, (pointer.current !== null ? preview : undefined) ?? currentTime);
  const percent = duration > 0 ? (value / duration) * 100 : 0;
  const fraction = duration > 0 ? (preview ?? 0) / duration : 0;

  return (
    <>
      <input
        className="recording-timeline"
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={value}
        disabled={duration <= 0}
        aria-label="录音播放进度"
        aria-valuetext={formatTime(value)}
        style={{ "--recording-progress": `${percent}%` } as CSSProperties}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = event.pointerId;
          setPreview(readPointerTime(event, duration));
        }}
        onPointerMove={(event) => {
          if (
            event.isPrimary &&
            (pointer.current === event.pointerId || event.pointerType === "mouse")
          ) {
            setPreview(readPointerTime(event, duration));
          }
        }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return;
          const time = readPointerTime(event, duration);
          pointer.current = null;
          onSeek(Math.round(time * 1000));
          const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
          const isHovering =
            event.pointerType === "mouse" &&
            event.clientX >= left &&
            event.clientX <= right &&
            event.clientY >= top &&
            event.clientY <= bottom;
          setPreview(isHovering ? time : undefined);
        }}
        onPointerLeave={() => {
          if (pointer.current === null) setPreview(undefined);
        }}
        onLostPointerCapture={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = null;
          setPreview(undefined);
        }}
        onBlur={() => {
          if (pointer.current === null) setPreview(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || pointer.current === null) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.releasePointerCapture(pointer.current);
          pointer.current = null;
          setPreview(undefined);
        }}
        onChange={(event) => {
          if (pointer.current !== null) return;
          const next = Number(event.currentTarget.value);
          onSeek(Math.round(next * 1000));
          if (event.currentTarget.matches(":focus-visible")) setPreview(next);
        }}
      />
      {preview !== undefined && duration > 0 ? (
        <>
          <i
            className="recording-seek-target"
            aria-hidden="true"
            style={{ left: `calc(8px + (100% - 16px) * ${fraction})` }}
          />
          <div
            className="recording-seek-preview"
            aria-hidden="true"
            style={{ "--seek-position": `${fraction * 100}%` } as CSSProperties}
          >
            <div className="recording-seek-preview-header">
              <time>{formatTime(preview)}</time>
              {marker ? <span>{marker.label || "手动标记"}</span> : null}
            </div>
            {line ? (
              <p>
                {speaker ? <strong>{speaker} · </strong> : null}
                {line.text}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}
