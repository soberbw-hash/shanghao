import {
  isPrivateRoomId,
  type ChatMessage,
  type DesktopApi,
  type RoomMember,
} from "@private-voice/shared";
import { useAppStore } from "../../store/appStore";
import { useRoomStore } from "../../store/roomStore";
import { useSettingsStore } from "../../store/settingsStore";

import { createChatNotificationThumbnail } from "../../utils/chatImage";
import { playUiSound } from "../audio/uiSound";

const SCENE_REACTION_SOUND_COOLDOWN_MS = 320;
let lastSceneReactionSoundAt = 0;

export const describeChatNotification = (message: ChatMessage): string => {
  const content = message.content.replace(/\s+/g, " ").trim();
  if (content && message.image) return `${content.slice(0, 145)} · 图片`;
  if (content) return content.slice(0, 160);
  if (message.image) return "发来了一张图片";
  return "发来了一条消息";
};

export const openNotifiedRoom = (roomId: string, chat: boolean, messageId?: string): void => {
  const app = useAppStore.getState();
  const inRoom =
    app.currentPage === "room" ||
    (app.currentPage === "settings" && app.settingsReturnTo === "room");
  const sameRoom = inRoom && useRoomStore.getState().room.roomId === roomId;
  if (chat && (sameRoom || isPrivateRoomId(roomId))) {
    useAppStore.setState({ chatNoticeTarget: { roomId, messageId } });
  }
  if (sameRoom) {
    app.navigate("room");
  } else if (isPrivateRoomId(roomId)) {
    app.setPendingRoomInvite(roomId, true);
    app.navigate(inRoom ? "room" : "home");
  } else {
    app.pushToast({ title: "这次房间会话已结束", tone: "neutral" });
  }
};

export const showRoomKnockNotice = (title: string, roomId: string, roomName: string): void => {
  const app = useAppStore.getState();
  const sameRoom = useRoomStore.getState().room.roomId === roomId;
  const viewingRoom = sameRoom && app.currentPage === "room";
  const returningToRoom =
    sameRoom && app.currentPage === "settings" && app.settingsReturnTo === "room";
  const actionLabel = returningToRoom
    ? "返回房间"
    : !viewingRoom && isPrivateRoomId(roomId)
      ? "进入房间"
      : undefined;

  app.pushToast({
    title,
    description: viewingRoom ? undefined : roomName,
    cardKind: "knock",
    actionLabel,
    onAction: actionLabel ? () => openNotifiedRoom(roomId, false) : undefined,
  });
};

export const sendSystemNotification = (
  payload: Parameters<DesktopApi["app"]["notify"]>[0],
): void => {
  const notify = window.desktopApi?.app?.notify;
  const room = payload.room;
  if (
    room &&
    room.kind !== "knock" &&
    document.hasFocus() &&
    document.visibilityState === "visible"
  ) {
    const app = useAppStore.getState();
    const readingChat =
      app.currentPage === "room" &&
      document.querySelector('[role="tabpanel"][aria-hidden="false"] .chat-message-list');
    if (readingChat) return;
    if (room.kind !== "chat") {
      app.pushToast({
        title: payload.title,
        description: payload.body,
        actionLabel: "进入房间",
        onAction: () => openNotifiedRoom(room.id, false),
      });
      return;
    }
  }
  if (typeof notify !== "function") return;
  if (room?.imageDataUrl) {
    void createChatNotificationThumbnail(room.imageDataUrl)
      .then((imageDataUrl) => notify({ ...payload, room: { ...room, imageDataUrl } }))
      .catch(() => undefined);
    return;
  }
  void notify(payload).catch(() => undefined);
};

export const playSceneReactionSound = (sound: "receive-message" | "send-message"): void => {
  const now = Date.now();
  if (now - lastSceneReactionSoundAt < SCENE_REACTION_SOUND_COOLDOWN_MS) return;
  lastSceneReactionSoundAt = now;
  playUiSound(sound);
};

export const presentRoomGreeting = (
  author: Pick<RoomMember, "id" | "nickname">,
  roomId: string,
  roomName: string,
): void => {
  const title = `${author.nickname} 向你打招呼`;
  playSceneReactionSound("receive-message");
  if (
    (!document.hasFocus() || document.visibilityState !== "visible") &&
    useSettingsStore.getState().settings?.isSystemNotificationEnabled !== false &&
    typeof window.desktopApi?.app?.notify === "function"
  ) {
    sendSystemNotification({
      title,
      body: roomName,
      room: { kind: "presence", id: roomId },
    });
    return;
  }
  useAppStore.getState().pushToast({
    title,
    description: roomName,
    tone: "neutral",
    dedupeKey: `room-greeting:${author.id}`,
    actionLabel: "进入房间",
    onAction: () => openNotifiedRoom(roomId, false),
  });
};
