import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { getShanghaiCalendarDate } from "@private-voice/shared";
import {
  RoomFestivalPreviewContext,
  useRoomFestivalPreview,
  type RoomFestivalPreview,
} from "../../hooks/useRoomFestival";
import { useRoomPreview } from "../../hooks/useRoomPreview";
import { useVisibleInterval } from "../../hooks/useVisualVisibility";
import {
  getRoomFestival,
  roomFestivalDate,
  roomFestivalDays,
  roomFestivalNames,
  roomFestivalPreviewInstant,
  type RoomFestival,
} from "../../features/voice-scene/roomFestivals";
import "./RoomFestivalPreview.css";

const festivalOptions = Object.entries(roomFestivalNames) as [RoomFestival, string][];

export function RoomFestivalPreviewProvider({ children }: { children: ReactNode }) {
  const { preview, setPreview } = useRoomPreview<RoomFestivalPreview>();
  const value = useMemo(() => ({ preview, setPreview }), [preview, setPreview]);
  return (
    <RoomFestivalPreviewContext.Provider value={value}>
      {children}
    </RoomFestivalPreviewContext.Provider>
  );
}

export function RoomFestivalPreviewControl() {
  const id = useId();
  const [today, setToday] = useState(() => getShanghaiCalendarDate());
  useVisibleInterval(() => setToday(getShanghaiCalendarDate()), 30_000);
  return (
    <>
      <button
        className="room-scene-control room-festival-preview-trigger"
        type="button"
        popoverTarget={id}
        title="节庆预览"
        aria-label="节庆预览"
      >
        <Sparkles size={16} aria-hidden="true" />
      </button>
      <RoomFestivalPreviewPanel id={id} today={today} />
    </>
  );
}

function RoomFestivalPreviewPanel({ id, today }: { id: string; today: string }) {
  const state = useRoomFestivalPreview();
  const panel = useRef<HTMLElement>(null);
  if (!state) return null;
  const { preview, setPreview } = state;
  const date = preview?.date ?? today;
  const year = Number(date.slice(0, 4));
  const scheduled = roomFestivalDays(year).sort(([, first], [, second]) => first - second);
  const activeFestival = preview?.festival ?? getRoomFestival(roomFestivalPreviewInstant(date));
  const closeExpiredPreview = () => {
    if (panel.current?.matches(":popover-open")) panel.current.hidePopover();
  };
  const setDate = (day: string) => {
    if (day && Number.isFinite(roomFestivalPreviewInstant(day)))
      setPreview({ date: day }, closeExpiredPreview);
  };
  const chooseFestival = (festival: RoomFestival) => {
    const registered = scheduled.find(([name]) => name === festival);
    setPreview(
      { festival, date: registered ? roomFestivalDate(year, registered[1]) : date },
      closeExpiredPreview,
    );
  };
  const stepFestival = (direction: -1 | 1) => {
    const current = festivalOptions.findIndex(([festival]) => festival === activeFestival);
    const start = current === -1 && direction === -1 ? 0 : current;
    const index = (start + direction + festivalOptions.length) % festivalOptions.length;
    const next = festivalOptions[index];
    if (next) chooseFestival(next[0]);
  };

  return (
    <section
      ref={panel}
      className="room-festival-preview"
      id={id}
      popover="auto"
      aria-label="节庆预览"
    >
      <header>
        <h2>节庆预览</h2>
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          aria-label="收起预览面板"
        >
          <X size={17} aria-hidden="true" />
        </button>
      </header>
      <label>
        节庆布置
        <select
          value={preview?.festival ?? ""}
          onChange={(event) => {
            const festival = event.target.value as RoomFestival;
            if (festival) chooseFestival(festival);
            else if (preview) setDate(date);
          }}
        >
          <option value="">选择节庆</option>
          {festivalOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        按日期核对（北京时间）
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label>
        {year} 年节庆日期
        <select
          value=""
          onChange={(event) => {
            const [festival, day] = event.target.value.split(":");
            if (festival && day) setDate(roomFestivalDate(year, Number(day)));
          }}
        >
          <option value="">选择日期</option>
          {scheduled.map(([festival, day]) => (
            <option key={`${festival}:${day}`} value={`${festival}:${day}`}>
              {roomFestivalDate(year, day).slice(5)} · {roomFestivalNames[festival]}
            </option>
          ))}
        </select>
      </label>
      <div className="room-festival-preview-actions">
        <button type="button" disabled={!preview} onClick={() => setPreview(undefined)}>
          返回今天
        </button>
      </div>
      <nav className="room-festival-preview-browse" aria-label="浏览节庆">
        <button
          type="button"
          aria-label="上一个节庆"
          title="上一个节庆"
          onClick={() => stepFestival(-1)}
        >
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <span aria-live="polite">
          {activeFestival ? roomFestivalNames[activeFestival] : "浏览节庆"}
        </span>
        <button
          type="button"
          aria-label="下一个节庆"
          title="下一个节庆"
          onClick={() => stepFestival(1)}
        >
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </nav>
    </section>
  );
}
