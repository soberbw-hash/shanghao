import { Check, Mic, X } from "lucide-react";
import type { AssistantMicrophone } from "../../features/ai/captureAssistantSpeech";
import { useAssistantDictation } from "../../features/ai/useAssistantDictation";
import "./ChatComposerDictation.css";

export function ChatComposerDictation({
  enabled,
  microphone,
  onText,
}: {
  enabled: boolean;
  microphone: AssistantMicrophone;
  onText: (text: string) => void;
}) {
  const dictation = useAssistantDictation(enabled, microphone, onText, "chat");
  const { stage, liveText, notice } = dictation;
  const listening = enabled && stage !== "typing";
  const isReadyToFinish = stage === "listening";
  const label = listening ? "说完了" : "语音输入聊天消息";
  return (
    <span className="chat-composer-dictation">
      {enabled && (listening || notice) ? (
        <span className="chat-composer-dictation-preview">
          <span role={notice ? "status" : undefined}>
            {notice ||
              liveText ||
              (stage === "opening"
                ? "正在连接麦克风…"
                : stage === "listening"
                  ? "正在听…"
                  : "正在转成文字…")}
          </span>
          <button
            type="button"
            aria-label={listening ? "取消听写" : "关闭听写提示"}
            onClick={dictation.typeInstead}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      ) : null}
      <button
        type="button"
        className="chat-composer-dictation-button"
        aria-label={label}
        title={label}
        disabled={!enabled || (listening && !isReadyToFinish)}
        onClick={listening ? dictation.finish : dictation.start}
      >
        {listening ? <Check size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
      </button>
    </span>
  );
}
