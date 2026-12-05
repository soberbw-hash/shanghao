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
  applyRoomMemoryNames,
  isPrivateRoomId,
  ROOM_CHRONICLE_SOLO_GRACE_MS,
  roomAutomaticMemoryText,
  roomMemoryNames,
} from "@private-voice/shared";
import { BookOpen, Info, Mic, MicOff } from "lucide-react";
import { useRoomStore } from "../../store/roomStore";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import { useChronicleArchive } from "../../features/room/useChronicleArchive";
import { RoomChronicleHistory } from "./RoomChronicleHistory";
import { RoomChronicleExport } from "./RoomChronicleExport";

const EMPTY_ENTRIES: [] = [];
const EMPTY_NAMES = new Map<string, string>();
const chronicleTimeFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
});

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
  const localId = useRoomStore((state) => state.room.members.find((member) => member.isLocal)?.id);
  const state = message?.state;
  const paused = message?.paused === true;
  const participating = !paused && !!localId && !!state?.participants.includes(localId);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const helpId = useId();
  const [helpDismissed, setHelpDismissed] = useState(false);
  const pendingRef = useRef(false);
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
  const newest = archive.entries.at(-1)?.id;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && newest) list.scrollTop = list.scrollHeight;
  }, [newest]);
  useScrollEdgeFade(listRef, archive.entries.length > 0);
  const names = memoryNames?.roomId === room.roomId ? memoryNames.names : EMPTY_NAMES;
  const stories = useMemo(
    () =>
      archive.entries.slice(-shown).map((entry) => (
        <article key={entry.id}>
          <time dateTime={new Date(entry.at).toISOString()}>
            {chronicleTimeFormat.format(entry.at)}
          </time>
          <div>
            <p>{applyRoomMemoryNames(entry.text, names)}</p>
          </div>
        </article>
      )),
    [archive.entries, names, shown],
  );
  const members = room.members.filter((member) => !member.isEmptySlot);
  const heard = members.filter((member) => state?.participants.includes(member.id));
  const act = async () => {
    if (pendingRef.current || !transport || !state) return;
    pendingRef.current = true;
    setPending(true);
    setError("");
    try {
      await transport.control("participate", state.sessionId, paused);
    } catch {
      setError("当前连接暂不可用，请稍后再试");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };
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
              {available ? "语音发送至云端转录，可随时暂停。" : "当前房间的服务器未提供转录。"}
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
          {available && state && (participating || paused) ? (
            <button
              type="button"
              className="chronicle-transcription-control"
              disabled={pending}
              title={paused ? "恢复我的转录" : "暂停我的转录"}
              aria-label={paused ? "恢复我的转录" : "暂停我的转录"}
              onClick={() => void act()}
            >
              {paused ? (
                <Mic size={16} aria-hidden="true" />
              ) : (
                <MicOff size={16} aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>
      </div>
      {archive.error ? (
        <p className="room-chronicle-hint" role="status">
          {archive.error}
        </p>
      ) : null}
      {error || message?.error || state?.notice ? (
        <p role="status" className="room-chronicle-hint">
          {error ||
            (message?.error === "chronicle_speech_quota"
              ? "语音服务额度不足，暂时无法听取新语音；已有纪事仍保留。"
              : state?.notice === "retrying" || message?.error === "chronicle_busy"
                ? "云端繁忙，后台会自动继续"
                : "纪事服务暂不可用，已有纪事仍保留")}
        </p>
      ) : null}
      <div className="room-list-viewport" data-room-list-edge={archive.entries.length > 0}>
        <div
          ref={listRef}
          className="room-chronicle-entries"
          aria-live="polite"
          aria-relevant="additions"
        >
          {archive.entries.length ? (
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
              {stories}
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
