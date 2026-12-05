import { memo, useEffect, useId, useState, type ReactNode } from "react";

import type { ChatImageAttachment, ChatMessage } from "@private-voice/shared";

import { playUiSound } from "../../features/audio/uiSound";
import { useAppStore } from "../../store/appStore";
import { useRoomStore } from "../../store/roomStore";
import { prepareChatImage } from "../../utils/chatImage";
import { TemporaryChatPanel } from "./TemporaryChatPanel";
import { writeRendererLog } from "../../utils/logger";
import type { AssistantBotMood } from "../../features/ai/useAssistantBotState";
import { isGameAssistantMessage } from "../../features/chat/gameAssistantMessage";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import { useRoomChronicleCapture } from "../../features/room/useRoomChronicleCapture";
import { RoomChroniclePanel } from "./RoomChroniclePanel";
import { readDefaultRoomContentTab, RoomContentTabs } from "./RoomContentTabs";
import type { RoomContentTab } from "../../features/chat/roomContentUnread";
import { useVoiceReplay } from "../../features/recording/useVoiceReplay";
import { VoiceReplayControl } from "../audio/VoiceReplayControl";
import { ChatComposerDictation } from "./ChatComposerDictation";
import type { AssistantMicrophone } from "../../features/ai/captureAssistantSpeech";

interface RoomChatPanelProps {
  chronicle?: RoomChronicleClient;
  sendChatMessage: (
    content: string,
    image?: ChatImageAttachment,
    existingClientMessageId?: string,
  ) => Promise<void>;
  recallChatMessage: (messageId: string) => Promise<void>;
  sendQuickMessage: (message: string) => Promise<void>;
  sendConfiguredQuickMessage: (presetId: string) => Promise<void>;
  onOpenQuickMessageSettings: () => void;
  onOpenRoomAi: () => void;
  onCloseRoomAi: () => void;
  isRoomAskOpen: boolean;
  roomAiPanel: ReactNode;
  presenceControls?: ReactNode;
  assistantMood: AssistantBotMood;
  onAssistantMoodChange: (mood: AssistantBotMood) => void;
  canSend: boolean;
  microphone?: AssistantMicrophone;
  reduceMotion: boolean;
}

/** Keeps chat traffic and composer state out of the room scene render domain. */
export const RoomChatPanel = memo(
  ({
    chronicle,
    sendChatMessage,
    recallChatMessage,
    sendQuickMessage,
    sendConfiguredQuickMessage,
    onOpenQuickMessageSettings,
    onOpenRoomAi,
    onCloseRoomAi,
    isRoomAskOpen,
    roomAiPanel,
    presenceControls,
    assistantMood,
    onAssistantMoodChange,
    canSend,
    microphone,
    reduceMotion,
  }: RoomChatPanelProps) => {
    const chronicleStatus = useRoomChronicleCapture(chronicle);
    // Capture and its shortcut stay mounted while viewing chat or closing the save dialog.
    const voiceReplay = useVoiceReplay();
    const [tab, setTab] = useState<RoomContentTab>(readDefaultRoomContentTab);
    const tabId = useId();
    const roomId = useRoomStore((state) => state.room.roomId);
    useEffect(() => setTab(readDefaultRoomContentTab()), [roomId]);
    const requestedChat = useAppStore((state) => state.chatNoticeTarget);
    const [focusedMessage, setFocusedMessage] = useState<typeof requestedChat>();
    useEffect(() => {
      if (!requestedChat || requestedChat.roomId !== roomId) return;
      setTab("chat");
      setFocusedMessage(requestedChat);
      if (isRoomAskOpen) onCloseRoomAi();
      useAppStore.setState({ chatNoticeTarget: undefined });
    }, [roomId, requestedChat, isRoomAskOpen, onCloseRoomAi]);
    const messages = useRoomStore((state) => state.chatMessages);
    const latestGameAssistantMessageId = messages
      .slice(-100)
      .reverse()
      .find(isGameAssistantMessage)?.id;
    const pushToast = useAppStore((state) => state.pushToast);
    const [chatInput, setChatInput] = useState("");
    useEffect(() => {
      if (latestGameAssistantMessageId) onAssistantMoodChange("gaming");
    }, [latestGameAssistantMessageId, onAssistantMoodChange]);
    const reportQuickMessageFailure = (error: unknown) => {
      const code =
        error instanceof Error &&
        ["signaling_not_connected", "quick_message_preset_unavailable"].includes(error.message)
          ? error.message
          : "quick_message_send_failed";
      void writeRendererLog("signaling", "warn", "Quick message send failed", { code });
      pushToast({
        tone: "warning",
        title: "快捷消息没有发出去",
        description:
          code === "quick_message_preset_unavailable"
            ? "这个音频已不可用，请重新绑定。"
            : code === "signaling_not_connected"
              ? "房间连接未就绪，请重新进入房间后再试。"
              : "发送失败，请稍后重试。",
      });
    };

    const send = async () => {
      const content = chatInput.trim();
      if (!content) return;
      setChatInput("");
      try {
        await sendChatMessage(content);
        playUiSound("send-message");
      } catch {
        // The room transport keeps the failed optimistic message available for retry.
      }
    };

    const sendImage = async (file: File) => {
      if (!canSend) return;
      try {
        const image = await prepareChatImage(file);
        await sendChatMessage("", image);
        playUiSound("send-message");
      } catch {
        pushToast({
          tone: "warning",
          title: "图片没有发出去",
          description: "请确认图片是 PNG、JPG 或 WebP 且不超过 8 MB，然后重试。",
        });
      }
    };

    return (
      <TemporaryChatPanel
        panelTitle={
          <RoomContentTabs
            roomId={roomId}
            messages={messages}
            tab={tab}
            onSelect={setTab}
            idPrefix={tabId}
          />
        }
        alternateContent={
          <RoomChroniclePanel
            transport={chronicle}
            status={chronicleStatus}
            replayControl={<VoiceReplayControl controller={voiceReplay} />}
          />
        }
        alternateContentActive={tab === "chronicle"}
        contentTabId={tabId}
        focusedMessage={focusedMessage?.roomId === roomId ? focusedMessage : undefined}
        className="h-full"
        messages={messages}
        chatInput={chatInput}
        onChatInputChange={setChatInput}
        onSend={() => void send()}
        onQuickSend={(message) => {
          void sendQuickMessage(message).catch(reportQuickMessageFailure);
        }}
        onQuickMessageSend={(presetId) => {
          void sendConfiguredQuickMessage(presetId).catch(reportQuickMessageFailure);
        }}
        onOpenQuickMessageSettings={onOpenQuickMessageSettings}
        onOpenRoomAi={onOpenRoomAi}
        onCloseRoomAi={onCloseRoomAi}
        isRoomAskOpen={isRoomAskOpen}
        roomAiPanel={roomAiPanel}
        presenceControls={presenceControls}
        assistantMood={assistantMood}
        onSendImage={sendImage}
        onRecall={async (messageId) => {
          try {
            await recallChatMessage(messageId);
          } catch {
            pushToast({
              tone: "danger",
              title: "撤回失败",
              description: "连接恢复后再试一次。",
            });
          }
        }}
        onRetry={async (message: ChatMessage) => {
          if (!message.clientMessageId) return;
          await sendChatMessage(message.content, message.image, message.clientMessageId);
        }}
        canSend={canSend}
        composerVoice={
          microphone ? (
            <ChatComposerDictation
              key={roomId}
              enabled={canSend && tab === "chat" && !isRoomAskOpen}
              microphone={microphone}
              onText={(text) =>
                setChatInput((draft) => [draft.trim(), text].filter(Boolean).join(" "))
              }
            />
          ) : null
        }
        unavailableLabel="连接恢复后可发送"
        reduceMotion={reduceMotion}
      />
    );
  },
);

RoomChatPanel.displayName = "RoomChatPanel";
