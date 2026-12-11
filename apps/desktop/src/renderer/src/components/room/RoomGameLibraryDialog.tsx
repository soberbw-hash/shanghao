import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Gamepad2 } from "lucide-react";
import type { DailyRoomReport, RoomGameLibraryEntry } from "@private-voice/shared";

import { getGameMonitorArtwork } from "./GameMonitorArtwork";
import { DialogPending } from "../base/AppDialog";
import "./RoomGameLibraryDialog.css";

const byName = new Intl.Collator("zh-CN", { numeric: true });

function gamesFromReports(reports: readonly DailyRoomReport[]): RoomGameLibraryEntry[] {
  const found = new Map<string, RoomGameLibraryEntry>();
  for (const report of reports) {
    const names = [
      ...report.games.map(({ name }) => name),
      ...report.gameActivities.map(({ gameName }) => gameName),
    ];
    for (const name of names) {
      const previous = found.get(name);
      found.set(name, {
        name,
        firstPlayedDate:
          previous && previous.firstPlayedDate < report.date
            ? previous.firstPlayedDate
            : report.date,
        lastPlayedDate:
          previous && previous.lastPlayedDate > report.date ? previous.lastPlayedDate : report.date,
      });
    }
  }
  return [...found.values()];
}

export function RoomGameLibrary({
  roomName,
  reports,
  loadGames,
  onBack,
}: {
  roomName: string;
  reports: readonly DailyRoomReport[];
  loadGames: () => Promise<RoomGameLibraryEntry[] | undefined>;
  onBack: () => void;
}) {
  const [history, setHistory] = useState<RoomGameLibraryEntry[]>();
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const fallback = useMemo(() => gamesFromReports(reports), [reports]);
  const games = useMemo(
    () =>
      [...(history ?? fallback)].sort(
        (a, b) =>
          b.lastPlayedDate.localeCompare(a.lastPlayedDate) || byName.compare(a.name, b.name),
      ),
    [history, fallback],
  );

  useEffect(() => {
    let current = true;
    void loadGames()
      .then(
        (result) => {
          if (current) setHistory(result);
        },
        () => undefined,
      )
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [attempt, loadGames]);

  return (
    <section className="room-game-library-inner">
      <header className="room-game-library-header">
        <button type="button" className="room-game-library-back" onClick={onBack} autoFocus>
          <ArrowLeft size={16} aria-hidden="true" />
          回忆柜
        </button>
        <div className="room-game-library-heading">
          <h2 id="room-game-library-title">房间玩过的游戏</h2>
          <p>
            {roomName || "当前房间"}
            {!loading && games.length ? ` · ${games.length} 款游戏` : ""}
          </p>
        </div>
      </header>
      <div className="room-game-library-content" aria-busy={loading}>
        {loading ? (
          <DialogPending label="正在读取房间游戏记录…" />
        ) : (
          <div className="app-dialog-reveal">
            {!history ? (
              <p className="room-game-library-status" role="status">
                完整记录暂不可用，显示已有的房间回顾记录。
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setAttempt((value) => value + 1);
                  }}
                >
                  重试
                </button>
              </p>
            ) : null}
            {games.length ? (
              <ul className="room-game-library-grid">
                {games.map(({ name, firstPlayedDate, lastPlayedDate }) => (
                  <li key={name} className="room-game-library-card">
                    <div className="room-game-library-artwork">
                      <img
                        src={getGameMonitorArtwork(name)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        onLoad={({ currentTarget: image }) => {
                          void image.decode().then(
                            () => {
                              image.dataset.decoded = "";
                            },
                            () => undefined,
                          );
                        }}
                      />
                    </div>
                    <div className="room-game-library-card-copy">
                      <strong title={name}>{name}</strong>
                      <time dateTime={lastPlayedDate} title={`最早记录 ${firstPlayedDate}`}>
                        最近记录 {lastPlayedDate}
                      </time>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="room-game-library-empty">
                <Gamepad2 size={28} aria-hidden="true" />
                <p>这个房间还没有游戏记录</p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
