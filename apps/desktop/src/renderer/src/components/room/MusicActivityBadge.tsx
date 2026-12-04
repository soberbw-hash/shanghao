import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { Music2 } from "lucide-react";

import type { MusicActivity, MusicProviderId } from "@private-voice/shared";

const musicProviderByAppName: ReadonlyMap<string, MusicProviderId> = new Map([
  ["apple music", "applemusic"],
  ["qq音乐", "qqmusic"],
  ["qq 音乐", "qqmusic"],
  ["spotify", "spotify"],
  ["网易云音乐", "netease"],
]);

// Optical bounds are matched for the 15 px seat glyph. The badge supplies the only frame.
const musicProviderMarks = {
  applemusic: (
    <path d="M8.5 6.4 21 3.5v13c0 2.5-2 4-4.1 4-1.7 0-2.9-1-2.9-2.5 0-1.9 1.8-3.2 3.8-3.2.5 0 .9.1 1.2.2V8.6l-8.5 2v7.9c0 2.5-1.9 4-4.1 4-1.7 0-2.9-1-2.9-2.5 0-1.9 1.8-3.2 3.8-3.2.5 0 .9.1 1.2.2Z" />
  ),
  netease: (
    <path
      d="M9 6.2C5.7 7.6 3.8 10.4 3.8 13.3a8.2 8.2 0 0 0 16.4 0c0-3-2.4-5.2-5.2-5.2-2.8 0-5.1 2-5.1 4.7 0 1.8 1.3 3 2.9 3 1.7 0 2.8-1.4 2.3-3.3L13.2 6c-.5-1.7.5-3.4 2.3-3.6.9-.1 1.7.2 2.4.8"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
    />
  ),
  qqmusic: (
    <path d="M10.7 14.2 14 3.4c.2-.7 1.2-.7 1.5 0 1.2 2.7 3.3 4.1 6.3 4.2-1.5 3.1-4.2 4.2-7.4 3.3l-2 6.7C11.7 20 9.1 21.4 6.5 21c-2.7-.4-4.1-2.2-3.4-4.2.8-2 3.6-3.3 6.1-3 .5.1 1 .2 1.5.4Z" />
  ),
  spotify: (
    <path
      d="M3.2 7.2c6-2 12.7-1.3 17.6 1.7M4.8 12.5c4.7-1.5 10.2-1 14 1.5M6.4 17.6c3.6-1 7.3-.7 10.6 1.2"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.3}
      strokeLinecap="round"
    />
  ),
} satisfies Record<MusicProviderId, React.JSX.Element>;

export const MusicProviderIcon = ({
  provider,
  appName,
}: {
  provider?: MusicProviderId;
  appName?: string;
}) => {
  const source = provider ?? musicProviderByAppName.get(appName?.trim().toLowerCase() ?? "");
  if (!source || !Object.hasOwn(musicProviderMarks, source)) {
    return <Music2 aria-hidden="true" />;
  }

  return (
    <svg
      className="music-provider-mark"
      data-music-provider={source}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      {musicProviderMarks[source]}
    </svg>
  );
};

export const MusicActivityBadge = ({
  activity,
  sharingName,
}: {
  activity: MusicActivity;
  sharingName?: string;
}) => {
  const displayText = activity.artist
    ? `${activity.trackTitle} · ${activity.artist}`
    : activity.trackTitle;
  const sourceLabel = sharingName ? `正在放歌 · ${sharingName}` : activity.providerName;
  const tooltipId = useId();
  const marqueeRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const [shouldScroll, setShouldScroll] = useState(false);
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);

  const openTooltip = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = undefined;
    setIsTooltipOpen(true);
  };

  const scheduleTooltipClose = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = undefined;
      setIsTooltipOpen(false);
    }, 220);
  };

  useEffect(
    () => () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  useLayoutEffect(() => {
    const marquee = marqueeRef.current;
    const text = textRef.current;
    if (!marquee || !text) return;

    const measure = () => setShouldScroll(text.scrollWidth > marquee.clientWidth + 2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(marquee);
    observer.observe(text);
    return () => observer.disconnect();
  }, [displayText]);

  return (
    <div
      className={`scene-character-cue music-activity-badge ${isTooltipOpen ? "is-tooltip-open" : ""}`}
      tabIndex={0}
      aria-label={`${sourceLabel}：${displayText}`}
      aria-describedby={tooltipId}
      aria-expanded={isTooltipOpen}
      onPointerEnter={openTooltip}
      onPointerLeave={scheduleTooltipClose}
      onFocus={openTooltip}
      onBlur={scheduleTooltipClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") setIsTooltipOpen(false);
      }}
    >
      <MusicProviderIcon provider={activity.provider} />
      <span id={tooltipId} className="music-activity-tooltip" role="tooltip">
        <strong>{sourceLabel}</strong>
        <span ref={marqueeRef} className="music-activity-marquee">
          <span className={`music-activity-marquee-track ${shouldScroll ? "is-scrolling" : ""}`}>
            <span ref={textRef} className="music-activity-marquee-item">
              {displayText}
            </span>
            {shouldScroll ? (
              <span className="music-activity-marquee-item" aria-hidden="true">
                {displayText}
              </span>
            ) : null}
          </span>
        </span>
      </span>
    </div>
  );
};
