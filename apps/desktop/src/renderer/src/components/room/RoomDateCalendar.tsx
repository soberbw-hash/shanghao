import { useEffect, useId, useRef, useState } from "react";
import { Circle } from "lucide-react";

import { useVisualVisibility, useVisibleInterval } from "../../hooks/useVisualVisibility";
import {
  roomFestivalNames,
  roomFestivalPreviewInstant,
} from "../../features/voice-scene/roomFestivals";
import { useRoomFestival, useRoomFestivalPreview } from "../../hooks/useRoomFestival";
import { useAccountStore } from "../../store/accountStore";
import { RoomAlmanac } from "./RoomAlmanac";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import calendarAsset from "../../assets/scenes/shanghao-room/calendar-blank-v2.png";

const MONTH_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "long",
});
const DAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Shanghai",
  day: "numeric",
});
const WEEKDAY_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  weekday: "long",
});
const YEAR_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
});
const DATE_ATTRIBUTE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const FULL_DATE_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
});
export const RoomDateCalendar = ({ chronicle }: { chronicle?: RoomChronicleClient }) => {
  const [today, setToday] = useState(() => new Date());
  const state = useRoomFestivalPreview();
  const preview = state?.preview;
  const date = preview ? new Date(roomFestivalPreviewInstant(preview.date)) : today;
  const almanacId = useId();
  const almanacTrigger = useRef<HTMLButtonElement>(null);
  const [almanacOpen, setAlmanacOpen] = useState(false);
  const [revealFortune, setRevealFortune] = useState(false);
  const visible = useVisualVisibility();
  const todayDate = DATE_ATTRIBUTE_FORMATTER.format(today);
  const accountId = useAccountStore((store) => store.snapshot.profile?.userId);
  const hintStorageKey = accountId
    ? `shanghao:almanac-opened:${accountId}`
    : "shanghao:almanac-opened";
  const [lastOpened, setLastOpened] = useState<{ key: string; date: string | null }>();
  const festival = useRoomFestival();
  const festivalSuffix = festival ? ` · ${roomFestivalNames[festival]}` : "";
  const showDailyHint =
    state &&
    !preview &&
    !almanacOpen &&
    lastOpened?.key === hintStorageKey &&
    lastOpened.date !== todayDate;

  useVisibleInterval(() => setToday(new Date()), 30_000);
  useEffect(() => {
    let date = null;
    try {
      date = window.localStorage.getItem(hintStorageKey);
    } catch {
      // The reminder still works for this session if storage is unavailable.
    }
    setLastOpened({ key: hintStorageKey, date });
  }, [hintStorageKey]);
  const showAlmanac = () => {
    if (almanacOpen) return;
    setAlmanacOpen(true);
    const now = new Date();
    const openedDate = DATE_ATTRIBUTE_FORMATTER.format(now);
    setRevealFortune(lastOpened?.key === hintStorageKey && lastOpened.date !== openedDate);
    setToday(now);
    setLastOpened({ key: hintStorageKey, date: openedDate });
    try {
      window.localStorage.setItem(hintStorageKey, openedDate);
    } catch {
      // Keep the in-memory dismissal when storage is unavailable.
    }
  };

  return (
    <div
      className="room-date-calendar"
      data-preview={preview?.festival ? "festival" : preview ? "date" : undefined}
    >
      <div className="room-date-calendar-face">
        {showDailyHint ? (
          <span
            key={`${hintStorageKey}:${todayDate}`}
            className="room-date-calendar-halo"
            data-paused={!visible || undefined}
            aria-hidden="true"
          />
        ) : null}
        <img
          className="room-date-calendar-art"
          src={calendarAsset}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        <div className="room-date-calendar-paper">
          <span className="room-date-calendar-head">
            <span className="room-date-calendar-rings" aria-hidden="true">
              <Circle />
              <Circle />
            </span>
            <span className="room-date-calendar-month" aria-hidden="true">
              {MONTH_FORMATTER.format(date)}
            </span>
          </span>
          <time
            className="room-date-calendar-today"
            dateTime={DATE_ATTRIBUTE_FORMATTER.format(date)}
          >
            <strong>{DAY_FORMATTER.format(date)}</strong>
            <span aria-hidden="true">{WEEKDAY_FORMATTER.format(date)}</span>
          </time>
        </div>
      </div>
      {state ? (
        <button
          ref={almanacTrigger}
          className="room-date-calendar-trigger"
          type="button"
          aria-controls={almanacId}
          aria-haspopup="dialog"
          aria-expanded={almanacOpen}
          onClick={showAlmanac}
          aria-label={
            preview
              ? "查看今天的黄历"
              : `今日黄历，${YEAR_FORMATTER.format(date)}${MONTH_FORMATTER.format(date)}${DAY_FORMATTER.format(date)}日，${WEEKDAY_FORMATTER.format(date)}${festivalSuffix}`
          }
        />
      ) : null}
      {preview ? <span className="room-date-calendar-preview-badge">预览中</span> : null}
      <span className="scene-ambient-tooltip room-date-calendar-tooltip" role="tooltip">
        {FULL_DATE_FORMATTER.format(date)}
        {festivalSuffix}
        {preview ? <small> · 点击查看今天的黄历</small> : null}
      </span>
      <RoomAlmanac
        id={almanacId}
        origin={almanacTrigger}
        open={almanacOpen}
        revealFortune={revealFortune}
        onClose={() => setAlmanacOpen(false)}
        today={todayDate}
        transport={chronicle}
      />
    </div>
  );
};
