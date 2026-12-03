import { useEffect, useId, useState } from "react";
import { History, X } from "lucide-react";
import {
  getRoomChronicleDate,
  type RoomChronicleDateSummary,
  type RoomChronicleDay,
} from "@private-voice/shared";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import "./RoomChronicleHistory.css";

const shanghaiTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
});

export function RoomChronicleHistory({ transport }: { transport: RoomChronicleClient }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [index, setIndex] = useState<RoomChronicleDateSummary[]>();
  const [date, setDate] = useState("");
  const [day, setDay] = useState<RoomChronicleDay>();
  const [error, setError] = useState("");
  const today = getRoomChronicleDate();
  useEffect(() => {
    if (!open) return;
    let current = true;
    setIndex(undefined);
    setDate("");
    setDay(undefined);
    setError("");
    void transport
      .readArchive()
      .then(({ dates = [] }) => {
        if (!current) return;
        setIndex(dates);
        setDate(dates[0]?.date ?? "");
      })
      .catch(() => {
        if (current) setError("历史纪事暂时加载不了");
      });
    return () => {
      current = false;
    };
  }, [open, refresh, today, transport]);

  useEffect(() => {
    if (!open || !date) return;
    let current = true;
    setError("");
    void transport
      .readArchive(date)
      .then(({ day }) => {
        if (current) setDay(day);
      })
      .catch(() => {
        if (current) setError("这一天的纪事暂时加载不了");
      });
    return () => {
      current = false;
    };
  }, [date, open, transport]);

  const entries = day?.date === date ? day.entries : undefined;
  return (
    <>
      <button className="chronicle-history-trigger" type="button" popoverTarget={id}>
        <History size={14} aria-hidden="true" /> 历史纪事
      </button>
      <section
        className="room-chronicle-history"
        id={id}
        popover="auto"
        aria-labelledby={id + "-title"}
        onToggle={(event) => setOpen(event.currentTarget.matches(":popover-open"))}
      >
        <header>
          <div>
            <h2 id={id + "-title"}>历史纪事</h2>
            <p>本房间最近 30 天 · 北京时间</p>
          </div>
          <button
            type="button"
            popoverTarget={id}
            popoverTargetAction="hide"
            aria-label="关闭历史纪事"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {index?.length ? (
          <label>
            日期
            <select value={date} onChange={(event) => setDate(event.currentTarget.value)}>
              {index.map((item) => (
                <option key={item.date} value={item.date}>
                  {item.date} · {item.count} 条
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {error ? (
          <p role="status">
            {error}。
            <button type="button" onClick={() => setRefresh((value) => value + 1)}>
              重试
            </button>
          </p>
        ) : entries?.length ? (
          <ol key={date}>
            {entries.map((entry) => (
              <li key={entry.id}>
                <time dateTime={new Date(entry.at).toISOString()}>
                  {shanghaiTime.format(entry.at)}
                </time>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p role="status">
            {!index || (date && !entries) ? "正在查看历史纪事…" : "这段时间还没有纪事。"}
          </p>
        )}
      </section>
    </>
  );
}
