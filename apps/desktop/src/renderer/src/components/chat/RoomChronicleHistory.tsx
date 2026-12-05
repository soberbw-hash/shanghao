import { useEffect, useId, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronRight, History } from "lucide-react";
import {
  applyRoomMemoryNames,
  type RoomChronicleDateSummary,
  type RoomChronicleDay,
} from "@private-voice/shared";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import { AppDialog, DialogPending } from "../base/AppDialog";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { Button } from "../base/Button";
import "./RoomChronicleHistory.css";

const shanghaiTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
});

export function RoomChronicleHistory({
  transport,
  names,
}: {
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
  useEffect(() => {
    if (!open || index) return;
    let current = true;
    void transport
      .readArchive()
      .then(({ dates = [] }) => {
        if (current) setIndex([...dates].sort((a, b) => b.date.localeCompare(a.date)));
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
            <p className="app-dialog-muted">{date ? "北京时间" : "本房间最近 30 天 · 北京时间"}</p>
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
            entries?.length ? (
              <ol className="chronicle-history-timeline">
                {[...entries]
                  .sort((a, b) => a.at - b.at)
                  .map((entry) => (
                    <li key={entry.id}>
                      <time dateTime={new Date(entry.at).toISOString()}>
                        {shanghaiTime.format(entry.at)}
                      </time>
                      <p>{applyRoomMemoryNames(entry.text, names)}</p>
                    </li>
                  ))}
              </ol>
            ) : (
              <p className="chronicle-history-empty">这一天还没有纪事。</p>
            )
          ) : index.length ? (
            <ul className="chronicle-history-days">
              {index.map((item) => (
                <li key={item.date}>
                  <button type="button" onClick={() => select(item.date)}>
                    <CalendarDays size={17} aria-hidden="true" />
                    <time dateTime={item.date}>{item.date}</time>
                    <span className="app-dialog-muted">{item.count} 条</span>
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
