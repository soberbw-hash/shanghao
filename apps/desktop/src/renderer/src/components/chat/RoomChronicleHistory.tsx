import { useEffect, useId, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronRight, Gamepad2, History } from "lucide-react";
import {
  getRoomChronicleDate,
  ROOM_CHRONICLE_RETENTION_DAYS,
  type DailyRoomGameMatch,
  type RoomChronicleDateSummary,
  type RoomChronicleDay,
} from "@private-voice/shared";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import {
  buildChronicleTimeline,
  chronicleTimeFormat,
  readChronicleGameMatches,
} from "../../features/room/roomChronicleTimeline";
import { useDailyRoomReportStore } from "../../store/dailyRoomReportStore";
import { AppDialog, DialogPending } from "../base/AppDialog";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { Button } from "../base/Button";
import "./RoomChronicleHistory.css";

export function RoomChronicleHistory({
  roomId,
  transport,
  names,
}: {
  roomId: string;
  transport: RoomChronicleClient;
  names: ReadonlyMap<string, string>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [index, setIndex] = useState<RoomChronicleDateSummary[]>();
  const [date, setDate] = useState("");
  const [day, setDay] = useState<RoomChronicleDay>();
  const [error, setError] = useState("");
  const reports = useDailyRoomReportStore((state) => state.reports[roomId]);
  useEffect(() => {
    if (!open || index) return;
    let current = true;
    void transport
      .readArchive()
      .then(({ dates = [] }) => {
        if (current) setIndex(dates);
      })
      .catch(() => {
        if (current) setError("历史纪事暂时加载不了");
      });
    return () => {
      current = false;
    };
  }, [open, index, refresh, transport]);

  useEffect(() => {
    if (!open || !date) return;
    let current = true;
    void transport
      .readArchive(date)
      .then(({ day }) => {
        if (current) setDay(day?.date === date ? day : { date, entries: [] });
      })
      .catch(() => {
        if (current) setError("这一天的纪事暂时加载不了");
      });
    return () => {
      current = false;
    };
  }, [date, open, refresh, transport]);

  const select = (next: string) => {
    setError("");
    setDay(undefined);
    setDate(next);
  };
  const entries = day?.date === date ? day.entries : undefined;
  const today = getRoomChronicleDate();
  const oldest = getRoomChronicleDate(
    Date.now() - (ROOM_CHRONICLE_RETENTION_DAYS - 1) * 86_400_000,
  );
  const matchesByDate = new Map<string, DailyRoomGameMatch[]>();
  for (const report of reports ?? []) {
    if (report.date < oldest || report.date > today || !Array.isArray(report.gameMatches)) continue;
    const matches = readChronicleGameMatches(report.gameMatches);
    if (matches?.length) matchesByDate.set(report.date, matches);
  }
  const entryCounts = new Map(index?.map((item) => [item.date, item.count]));
  const dates = [...new Set([...entryCounts.keys(), ...matchesByDate.keys()])].sort().reverse();
  const timeline = buildChronicleTimeline(
    entries ?? [],
    (day?.date === date ? day.gameMatches : undefined) ?? matchesByDate.get(date) ?? [],
    names,
    date,
  );
  return (
    <>
      <button
        className="chronicle-history-trigger"
        type="button"
        aria-label="历史纪事"
        title="历史纪事"
        onClick={() => {
          setIndex(undefined);
          select("");
          setOpen(true);
        }}
      >
        <History size={16} aria-hidden="true" />
      </button>
      <AppDialog
        open={open}
        onDismiss={() => setOpen(false)}
        className="room-chronicle-history"
        aria-labelledby={id}
      >
        <header className="chronicle-history-header">
          <div>
            {date && (
              <button className="chronicle-history-back" type="button" onClick={() => select("")}>
                <ArrowLeft size={16} aria-hidden="true" /> 历史纪事
              </button>
            )}
            <h2 id={id}>{date || "历史纪事"}</h2>
            <p className="app-dialog-muted">
              {date ? "北京时间 04:30 换日" : "本房间最近 30 天 · 北京时间 04:30 换日"}
            </p>
          </div>
          <DialogCloseButton label="关闭历史纪事" onClick={() => setOpen(false)} />
        </header>
        <div key={date} className="chronicle-history-scroll">
          {error ? (
            <div className="chronicle-history-empty" role="status">
              <p>{error}。</p>
              <Button
                variant="secondary"
                onClick={() => {
                  setError("");
                  setRefresh((value) => value + 1);
                }}
              >
                重试
              </Button>
            </div>
          ) : !index || (date && !entries) ? (
            <DialogPending label="正在加载历史纪事…" />
          ) : date ? (
            timeline.length ? (
              <ol className="chronicle-history-timeline">
                {timeline.map((entry) => (
                  <li key={entry.key} data-entry-kind={entry.kind}>
                    <time dateTime={new Date(entry.at).toISOString()}>
                      {chronicleTimeFormat.format(entry.at)}
                    </time>
                    {entry.kind === "note" ? (
                      <p>{entry.text}</p>
                    ) : (
                      <small className="chronicle-history-match">
                        <Gamepad2 size={13} aria-hidden="true" />
                        <span>{entry.text}</span>
                      </small>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="chronicle-history-empty">这一天还没有纪事。</p>
            )
          ) : dates.length ? (
            <ul className="chronicle-history-days">
              {dates.map((day) => (
                <li key={day}>
                  <button type="button" onClick={() => select(day)}>
                    <CalendarDays size={17} aria-hidden="true" />
                    <time dateTime={day}>{day}</time>
                    <span className="app-dialog-muted">
                      {entryCounts.get(day) ? `${entryCounts.get(day)} 条` : "对局动态"}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="chronicle-history-empty">这段时间还没有纪事。</p>
          )}
        </div>
      </AppDialog>
    </>
  );
}
