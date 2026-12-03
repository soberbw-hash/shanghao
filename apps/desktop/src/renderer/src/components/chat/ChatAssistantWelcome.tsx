import type { AssistantBotMood } from "../../features/ai/useAssistantBotState";
import { AssistantBotAvatar } from "../room/AssistantBotAvatar";
import { AssistantBotCompanion } from "../room/AssistantBotCompanion";
import type { ReactNode } from "react";

export const ChatAssistantEntry = ({
  mood,
  isOpen,
  onToggle,
}: {
  mood: AssistantBotMood;
  isOpen: boolean;
  onToggle: () => void;
}) => (
  <button
    type="button"
    className="chat-ai-entry"
    aria-label={isOpen ? "收起 AI 助手" : "打开 AI 助手"}
    aria-expanded={isOpen}
    aria-controls="chat-ai-welcome"
    title={isOpen ? "收起 AI 助手" : "打开 AI 助手"}
    onClick={onToggle}
  >
    <AssistantBotAvatar mood={mood} size={32} />
  </button>
);

export const ChatAssistantWelcome = ({
  mood,
  isOpen,
  roomAiPanel,
  onClose,
}: {
  mood: AssistantBotMood;
  isOpen: boolean;
  roomAiPanel: ReactNode;
  onClose: () => void;
}) => {
  return (
    <div className="chat-ai-welcome-shell" data-open={isOpen}>
      <div className="chat-ai-welcome-clip">
        <aside
          id="chat-ai-welcome"
          className="chat-ai-welcome"
          aria-label="AI 助手"
          aria-hidden={!isOpen}
          inert={!isOpen}
        >
          <AssistantBotCompanion mood={mood} active={isOpen} />
          <div className="chat-ai-welcome-copy">{roomAiPanel}</div>
          <button
            type="button"
            className="chat-ai-welcome-close"
            aria-label="关闭 AI 助手卡片"
            onClick={onClose}
          >
            ×
          </button>
        </aside>
      </div>
    </div>
  );
};
