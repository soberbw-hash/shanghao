import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessage } from "@private-voice/shared";
import { Check, MessageCircle, NotebookPen } from "lucide-react";
import { LayoutGroup, motion } from "framer-motion";
import { RoomContentReadCursor, type RoomContentTab } from "../../features/chat/roomContentUnread";
import { motionSpring } from "../../features/motion/motionSystem";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useRoomStore } from "../../store/roomStore";
import "./RoomContentTabs.css";

const defaultTabKey = "shanghao:default-room-content";
export const readDefaultRoomContentTab = (): RoomContentTab =>
  localStorage.getItem(defaultTabKey) === "chronicle" ? "chronicle" : "chat";

export function RoomContentTabs({
  roomId,
  messages,
  tab,
  onSelect,
  idPrefix,
}: {
  roomId: string;
  messages: ChatMessage[];
  tab: RoomContentTab;
  onSelect: (tab: RoomContentTab) => void;
  idPrefix: string;
}) {
  const chronicle = useRoomStore((state) => state.chronicle?.state);
  const localId = useRoomStore((state) => state.room.members.find((member) => member.isLocal)?.id);
  const transmitting = !!localId && !!chronicle?.participants.includes(localId);
  const cursor = useRef(new RoomContentReadCursor());
  const reducedMotion = usePrefersReducedMotion();
  const [unread, setUnread] = useState({ chat: false, chronicle: false });
  const [defaultTab, setDefaultTab] = useState(readDefaultRoomContentTab);
  const [menu, setMenu] = useState<{ key: RoomContentTab; x: number; y: number }>();
  const menuRef = useRef<HTMLDivElement>(null);
  const menuItemRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!menu) return;
    if (!menuRef.current?.matches(":popover-open")) menuRef.current?.showPopover();
    menuItemRef.current?.focus();
  }, [menu]);
  const showMenu = (key: RoomContentTab, button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect();
    setMenu({
      key,
      x: Math.max(8, Math.min(rect.left, window.innerWidth - 188)),
      y: Math.min(rect.bottom + 6, window.innerHeight - 52),
    });
  };
  useEffect(() => {
    setUnread(cursor.current.observe(roomId, messages, chronicle, tab));
  }, [roomId, messages, chronicle, tab]);
  const select = (next: RoomContentTab) => {
    setUnread(cursor.current.read(next));
    onSelect(next);
  };
  return (
    <>
      <span className="chat-content-tabs" role="tablist" aria-label="房间内容">
        <LayoutGroup id={idPrefix}>
          {(["chat", "chronicle"] as const).map((key) => (
            <button
              key={key}
              id={`${idPrefix}-tab-${key}`}
              type="button"
              role="tab"
              aria-controls={`${idPrefix}-panel-${key}`}
              aria-selected={tab === key}
              aria-label={`${key === "chat" ? "聊天" : "纪事"}${key === "chronicle" && transmitting ? "，语音转录中" : ""}${unread[key] ? "，有新内容" : ""}`}
              tabIndex={tab === key ? 0 : -1}
              onClick={() => select(key)}
              onContextMenu={(event) => {
                event.preventDefault();
                showMenu(key, event.currentTarget);
              }}
              onKeyDown={(event) => {
                if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                  event.preventDefault();
                  showMenu(key, event.currentTarget);
                  return;
                }
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? "chat"
                    : event.key === "End"
                      ? "chronicle"
                      : key === "chat"
                        ? "chronicle"
                        : "chat";
                select(next);
                document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
              }}
            >
              {tab === key ? (
                <motion.span
                  aria-hidden="true"
                  className="chat-content-tab-selection"
                  layoutId={reducedMotion ? undefined : "room-content-selection"}
                  transition={{ type: "spring", ...motionSpring.compact }}
                />
              ) : null}
              {key === "chat" ? (
                <MessageCircle size={13} aria-hidden="true" />
              ) : (
                <NotebookPen size={13} aria-hidden="true" />
              )}
              {key === "chat" ? "聊天" : "纪事"}
              {key === "chronicle" && transmitting ? <span> · 转录中</span> : null}
              {unread[key] ? <span className="chat-content-unread" aria-hidden="true" /> : null}
            </button>
          ))}
        </LayoutGroup>
      </span>
      <div
        ref={menuRef}
        className="room-content-default-menu"
        popover="auto"
        style={menu ? { left: menu.x, top: menu.y } : undefined}
      >
        <button
          ref={menuItemRef}
          type="button"
          onClick={() => {
            if (!menu) return;
            localStorage.setItem(defaultTabKey, menu.key);
            setDefaultTab(menu.key);
            select(menu.key);
            menuRef.current?.hidePopover();
            document.getElementById(`${idPrefix}-tab-${menu.key}`)?.focus();
          }}
        >
          {menu?.key === defaultTab && <Check size={14} aria-hidden="true" />}
          {menu?.key === defaultTab ? "下次默认打开" : "设为默认打开"}
          {menu?.key === "chronicle" ? "纪事" : "聊天"}
        </button>
      </div>
    </>
  );
}
