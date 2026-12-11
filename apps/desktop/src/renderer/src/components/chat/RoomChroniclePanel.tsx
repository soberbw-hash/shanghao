import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useScrollEdgeFade } from "../../features/motion/useScrollEdgeFade";
import {
  isPrivateRoomId,
  ROOM_CHRONICLE_SOLO_GRACE_MS,
  roomAutomaticMemoryText,
  roomMemoryNames,
} from "@private-voice/shared";
import { BookOpen, Gamepad2, Info } from "lucide-react";
import { useRoomStore } from "../../store/roomStore";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import { useChronicleArchive } from "../../features/room/useChronicleArchive";
import {
  buildChronicleTimeline,
  chronicleTimeFormat,
} from "../../features/room/roomChronicleTimeline";
import { RoomChronicleHistory } from "./RoomChronicleHistory";
import { RoomChronicleExport } from "./RoomChronicleExport";
import "./RoomChroniclePanel.css";

const EMPTY_ENTRIES: [] = [];
const EMPTY_NAMES = new Map<string, string>();
export function RoomChroniclePanel({
  transport,
  status,
  replayControl,
}: {
  transport?: RoomChronicleClient;
  status: string;
  replayControl?: ReactNode;
}) {
  const message = useRoomStore((state) => state.chronicle);
  const room = useRoomStore((state) => state.room);
  const state = message?.state;
  const helpId = useId();
  const [helpDismissed, setHelpDismissed] = useState(false);
  const [shown, setShown] = useState(60);
  const archive = useChronicleArchive(room.roomId, state?.entries ?? EMPTY_ENTRIES, message?.day);
  useEffect(() => setShown(60), [message?.day?.date, room.roomId]);
  const [memoryNames, setMemoryNames] = useState<{ roomId: string; names: Map<string, string> }>();
  useEffect(() => {
    const roomId = room.roomId;
    const api = window.desktopApi?.roomMemory;
    if (!api || !isPrivateRoomId(roomId)) return;
    let active = true;
    let generation = 0;
    const load = () => {
      const request = ++generation;
      void api
        .get(roomId)
        .then((memory) => {
          if (active && request === generation) {
            setMemoryNames({
              roomId,
              names: roomMemoryNames(memory.manualText, roomAutomaticMemoryText(memory)),
            });
          }
        })
        .catch(() => undefined);
    };
    const refresh = (event: Event) => {
      if ((event as CustomEvent<string>).detail === roomId) load();
    };
    load();
    window.addEventListener("shanghao:room-memory-saved", refresh);
    return () => {
      active = false;
      window.removeEventListener("shanghao:room-memory-saved", refresh);
    };
  }, [room.roomId]);
  const listRef = useRef<HTMLDivElement>(null);
  const names = memoryNames?.roomId === room.roomId ? memoryNames.names : EMPTY_NAMES;
  const timeline = useMemo(() => {
    const entries = archive.entries.slice(-shown);
    const oldest = archive.entries.length > shown ? entries[0]?.at : undefined;
    return buildChronicleTimeline(
      entries,
      message?.day?.gameMatches ?? [],
      names,
      message?.day?.date,
    ).filter((entry) => oldest === undefined || entry.at >= oldest);
  }, [archive.entries, message?.day?.date, message?.day?.gameMatches, names, shown]);
  const newest = timeline.at(-1)?.key;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && newest) list.scrollTop = list.scrollHeight;
  }, [newest]);
  useScrollEdgeFade(listRef, timeline.length > 0);
  const members = room.members.filter((member) => !member.isEmptySlot);
  const heard = members.filter((member) => state?.participants.includes(member.id));
  const available = message?.available === true;
  return (
    <section className="room-chronicle" aria-label="房间转录纪事">
      <div className="chronicle-source-status">
        <span>{state ? "房间转录中" : available ? "等待自动转录" : "转录未开启"}</span>
        <span
          className="chronicle-source-help"
          data-dismissed={helpDismissed}
          onPointerEnter={() => setHelpDismissed(false)}
        >
          <button
            type="button"
            className="chronicle-source-info"
            aria-label="转录说明"
            aria-describedby={helpId}
            onFocus={() => setHelpDismissed(false)}
            onBlur={() => setHelpDismissed(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setHelpDismissed(true);
              }
            }}
          >
            <Info size={14} aria-hidden="true" />
          </button>
          <span id={helpId} className="chronicle-source-tooltip" role="tooltip">
            <span className="chronicle-source-tooltip-line">
              {available
                ? "房间语音发送至云端转录。静音时不会转录你的声音。"
                : "当前房间的服务器未提供转录。"}
            </span>
            {available ? (
              <span>
                两人在线自动开始，独处满 {ROOM_CHRONICLE_SOLO_GRACE_MS / 60_000} 分钟结束。
              </span>
            ) : null}
            {heard.length ? (
              <span>
                参与：
                {heard
                  .map(({ nickname }) => names.get(nickname.toLowerCase()) ?? nickname)
                  .join("、")}
              </span>
            ) : null}
          </span>
        </span>
        {state ? (
          <span className="chronicle-source-count" title="参与转录的人数">
            {heard.length}/{members.length}
            <span className="sr-only"> 人参与转录</span>
          </span>
        ) : null}
        <div className="room-chronicle-toolbar" aria-label="纪事操作">
          {replayControl}
          {transport && message?.archiveAvailable ? (
            <RoomChronicleHistory
              roomId={room.roomId}
              key={room.roomId}
              transport={transport}
              names={names}
            />
          ) : null}
          <RoomChronicleExport
            key={room.roomId}
            date={message?.day?.date}
            enabled={archive.stored && archive.entries.length > 0}
            exportStories={archive.exportStories}
          />
        </div>
      </div>
      {archive.error ? (
        <p className="room-chronicle-hint" role="status">
          {archive.error}
        </p>
      ) : null}
      {message?.error || state?.notice ? (
        <p role="status" className="room-chronicle-hint">
          {message?.error === "chronicle_speech_quota"
            ? "语音服务额度不足，暂时无法听取新语音；已有纪事仍保留。"
            : state?.notice === "retrying" || message?.error === "chronicle_busy"
              ? "云端繁忙，后台会自动继续"
              : "纪事服务暂不可用，已有纪事仍保留"}
        </p>
      ) : null}
      <div className="room-list-viewport" data-room-list-edge={timeline.length > 0}>
        <div
          ref={listRef}
          className="room-chronicle-entries"
          aria-live="polite"
          aria-relevant="additions"
        >
          {timeline.length ? (
            <>
              {archive.entries.length > shown ? (
                <button
                  type="button"
                  className="chronicle-earlier"
                  onClick={() => setShown((count) => count + 60)}
                >
                  查看更早的纪事（共{archive.entries.length}条）
                </button>
              ) : null}
              {timeline.map((entry) => {
                const time = (
                  <time dateTime={new Date(entry.at).toISOString()}>
                    {chronicleTimeFormat.format(entry.at)}
                  </time>
                );
                return entry.kind === "match" ? (
                  <div className="chronicle-match-divider" key={entry.key}>
                    <Gamepad2 size={13} aria-hidden="true" />
                    {time}
                    <span>{entry.text}</span>
                  </div>
                ) : (
                  <article key={entry.key}>
                    {time}
                    <div>
                      <p>{entry.text}</p>
                    </div>
                  </article>
                );
              })}
            </>
          ) : (
            <div className="room-chronicle-empty">
              <BookOpen size={26} />
              <p>
                {state
                  ? "收到语音后，纪事会分段出现。"
                  : message?.day
                    ? "今天还没有纪事。"
                    : "房间有两人在线时会自动开始转录。"}
              </p>
            </div>
          )}
        </div>
      </div>
      {status && state ? (
        <p className="room-chronicle-hint" role="status">
          {status}
        </p>
      ) : null}
    </section>
  );
}
