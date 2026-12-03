import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ArrowUp, Check, History, Keyboard, Mic, Send, Square, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

import type { VoiceMemoryAnswer } from "@private-voice/shared";

import { popoverSurfaceVariants, reducedFadeVariants } from "../../features/motion/motionPresets";
import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { roomAiError } from "../../features/room/roomAiError";
import { useRoomAiShare } from "../../features/room/useRoomAiShare";
import { formatRoomSourceTime, roomQuestionSources } from "../../features/room/roomQuestionSource";
import { AssistantBotAvatar } from "./AssistantBotAvatar";
import type { AssistantBotMood } from "../../features/ai/useAssistantBotState";
import type { AssistantMicrophone } from "../../features/ai/captureAssistantSpeech";
import { useAssistantDictation } from "../../features/ai/useAssistantDictation";
import "./RoomAssistantDictation.css";

import {
  readQuestionHistory,
  rememberQuestion,
  roomQuestionHistoryKey,
} from "../../features/room/roomQuestionHistory";

interface RoomAskDialogProps {
  roomId: string;
  isOpen: boolean;
  inline?: boolean;
  reduceMotion: boolean;
  microphone?: AssistantMicrophone;
  onClose: () => void;
  onOpenResult: (target: { filePath: string; startMs: number }) => void;
  onSendToChat: (content: string, clientMessageId: string) => Promise<void>;
  canSend: boolean;
  onAssistantMoodChange: (mood: AssistantBotMood) => void;
}

type PendingAction = "ask";

/** One room-level entry for asking a question without blocking the room. */
export const RoomAskDialog = ({
  roomId,
  isOpen,
  inline = false,
  reduceMotion,
  microphone,
  onClose,
  onOpenResult,
  onSendToChat,
  canSend,
  onAssistantMoodChange,
}: RoomAskDialogProps) => {
  const sharing = useRoomAiShare(onSendToChat, roomId);
  const { clearNotice } = sharing;
  const inputRef = useRef<HTMLInputElement>(null);
  const askSequenceRef = useRef(0);
  const requestPendingRef = useRef(false);
  const [query, setQuery] = useState("");
  const [submittedQuestion, setSubmittedQuestion] = useState("");
  const [pending, setPending] = useState<PendingAction>();
  const [stopping, setStopping] = useState(false);
  const [pendingSeconds, setPendingSeconds] = useState(0);
  const [answer, setAnswer] = useState<VoiceMemoryAnswer>();
  const [error, setError] = useState<string>();
  const [questionHistory, setQuestionHistory] = useState(() => readQuestionHistory(roomId));
  const [retainedOpen, setRetainedOpen] = useState(isOpen);
  const cancelActiveQuestion = useCallback(() => {
    askSequenceRef.current += 1;
    if (!requestPendingRef.current) return false;
    requestPendingRef.current = false;
    void window.desktopApi.ai.cancelQuestion().catch(() => undefined);
    return true;
  }, []);
  useLayoutEffect(() => {
    if (isOpen) {
      setQuery("");
      setSubmittedQuestion("");
      setAnswer(undefined);
      setError(undefined);
      setPending(undefined);
      setStopping(false);
      setPendingSeconds(0);
      clearNotice();
      setRetainedOpen(true);
      return;
    }
    const timer = window.setTimeout(() => setRetainedOpen(false), inline ? 280 : 0);
    return () => window.clearTimeout(timer);
  }, [clearNotice, inline, isOpen]);
  useLayoutEffect(() => {
    if (!isOpen && cancelActiveQuestion()) onAssistantMoodChange("idle");
  }, [cancelActiveQuestion, isOpen, onAssistantMoodChange]);
  useLayoutEffect(
    () => () => {
      cancelActiveQuestion();
    },
    [cancelActiveQuestion],
  );

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose, isOpen]);

  useEffect(() => {
    if (pending !== "ask") {
      setPendingSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const update = () => setPendingSeconds(Math.floor((Date.now() - startedAt) / 1_000));
    update();
    const timer = window.setInterval(update, 1_000);
    return () => window.clearInterval(timer);
  }, [pending]);

  const ask = async (question: string) => {
    const value = question.trim();
    if (!isOpen || !value || requestPendingRef.current || pending || sharing.sending) return;
    const sequence = ++askSequenceRef.current;
    requestPendingRef.current = true;
    setSubmittedQuestion(value);
    setPending("ask");
    onAssistantMoodChange("thinking");
    setStopping(false);
    setError(undefined);
    setAnswer(undefined);
    sharing.clearNotice();
    try {
      const nextAnswer = await window.desktopApi.ai.askMemory({ question: value, roomId });
      if (sequence !== askSequenceRef.current) return;
      if (
        typeof nextAnswer?.text !== "string" ||
        !nextAnswer.text.trim() ||
        !Array.isArray(nextAnswer.sources)
      )
        throw new Error("ai_invalid_json_response");
      const scopedAnswer = { ...nextAnswer, sources: roomQuestionSources(nextAnswer, roomId) };
      setAnswer(scopedAnswer);
      setQuery("");
      onAssistantMoodChange("idle");
      setQuestionHistory((current) => rememberQuestion(roomId, current, value, scopedAnswer));
    } catch (cause) {
      if (sequence !== askSequenceRef.current) return;
      setError(roomAiError(cause));
      onAssistantMoodChange("error");
    } finally {
      if (sequence === askSequenceRef.current) {
        requestPendingRef.current = false;
        setPending(undefined);
      }
    }
  };

  const dictation = useAssistantDictation(inline && isOpen, microphone, (text, origin) => {
    if (!isOpen) return;
    if (origin === "on-open" && !query.trim()) {
      const question = text.slice(0, 500).trimEnd();
      setQuery(question);
      void ask(question);
      return;
    }
    setQuery((current) => [current.trim(), text].filter(Boolean).join(" ").slice(0, 500));
  });
  const isDictating = inline && dictation.stage !== "typing";
  useEffect(() => {
    if (!isOpen || isDictating || pending) return;
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(timer);
  }, [isDictating, isOpen, pending]);

  const stopAsk = async () => {
    if (pending !== "ask" || stopping) return;
    const sequence = askSequenceRef.current;
    setStopping(true);
    try {
      const stopped = await window.desktopApi.ai.cancelQuestion();
      if (!stopped || sequence !== askSequenceRef.current) return;
      setStopping(false);
      askSequenceRef.current += 1;
      requestPendingRef.current = false;
      setPending(undefined);
      setError("已经停止这次回答，可以继续使用房间或重新提问。");
      onAssistantMoodChange("idle");
    } catch {
      if (sequence !== askSequenceRef.current) return;
      setError("停止回答没有成功，请关闭提问窗口后重试。");
      onAssistantMoodChange("error");
    } finally {
      if (sequence === askSequenceRef.current) setStopping(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen || (inline && retainedOpen) ? (
        <motion.aside
          key="room-ask-dialog"
          role="dialog"
          aria-hidden={!isOpen}
          inert={!isOpen}
          aria-labelledby="room-ask-title"
          className={`room-ask-popover${inline ? " room-ask-inline" : ""}`}
          variants={
            inline ? undefined : reduceMotion ? reducedFadeVariants : popoverSurfaceVariants
          }
          initial={inline ? false : "initial"}
          animate={inline ? undefined : "open"}
          exit={inline ? undefined : "closed"}
        >
          <header className="room-ai-header">
            <div className="room-ai-title">
              <span className="room-ai-title-icon" aria-hidden="true">
                <AssistantBotAvatar mood={pending === "ask" ? "thinking" : "idle"} size={44} />
              </span>
              <span>
                <h2 id="room-ask-title" className="text-balance">
                  {inline ? "语音记录提问" : "上号 AI"}
                </h2>
                <small>{inline ? "直接提问，查看房间语音记录" : "游戏助手"}</small>
              </span>
            </div>
            <DialogCloseButton label={inline ? "关闭提问" : "关闭提问浮窗"} onClick={onClose} />
          </header>

          <div className="room-ask-popover-body">
            {submittedQuestion ? (
              <p className="room-ai-user-question">{submittedQuestion}</p>
            ) : null}

            {isDictating ? (
              <div className="room-ai-dictation" data-stage={dictation.stage}>
                <div className="room-ai-dictation-status" role="status">
                  <span className="room-ai-dictation-wave" ref={dictation.wave} aria-hidden="true">
                    {Array.from({ length: 15 }, (_, index) => (
                      <i
                        key={index}
                        style={{ "--wave-height": [0.5, 0.8, 0.65, 1][index % 4] } as CSSProperties}
                      />
                    ))}
                  </span>
                  <span>
                    {dictation.stage === "opening"
                      ? "正在连接麦克风"
                      : dictation.stage === "listening"
                        ? "正在听，请说"
                        : "正在转成文字"}
                  </span>
                </div>
                <div className="room-ai-dictation-controls">
                  <button
                    type="button"
                    className="room-ai-type-instead"
                    onClick={dictation.typeInstead}
                    aria-label="改用键盘"
                    title="停止听写，改用键盘"
                  >
                    <Keyboard aria-hidden="true" />
                    <span>改用键盘</span>
                  </button>
                  {dictation.stage === "listening" ? (
                    <button
                      type="button"
                      onClick={dictation.finish}
                      aria-label="说完了"
                      title="说完了"
                    >
                      <Check aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                {dictation.liveText ? (
                  <p className="room-ai-dictation-transcript">{dictation.liveText}</p>
                ) : null}
              </div>
            ) : (
              <div className="room-ai-composer" data-pending={pending === "ask" ? "true" : "false"}>
                <input
                  ref={inputRef}
                  value={query}
                  maxLength={500}
                  disabled={pending === "ask" || sharing.sending}
                  aria-label="输入问题"
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) void ask(query);
                  }}
                  placeholder="输入问题"
                />
                {inline ? (
                  <button
                    type="button"
                    className="room-ai-dictate"
                    disabled={Boolean(pending) || sharing.sending}
                    onClick={dictation.start}
                    aria-label="语音输入"
                    title="语音输入"
                  >
                    <Mic aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="room-ai-send"
                  disabled={!query.trim() || Boolean(pending) || sharing.sending}
                  onClick={() => void ask(query)}
                  aria-label="发送问题"
                >
                  <ArrowUp aria-hidden="true" />
                </button>
              </div>
            )}
            {inline && dictation.notice ? (
              <p className="room-ai-dictation-notice" role="status">
                {dictation.notice}
              </p>
            ) : null}
            {pending === "ask" ? (
              <div className="room-ai-working" role="status" aria-live="polite">
                <span className="room-ai-working-icon" aria-hidden="true">
                  <AssistantBotAvatar mood="thinking" size={36} />
                </span>
                <span>
                  <strong>正在回答</strong>
                  <small>
                    {pendingSeconds >= 8
                      ? `已等待 ${pendingSeconds} 秒，可以停止后重新提问。`
                      : "问题已经提交，不需要重复点击。"}
                  </small>
                </span>
              </div>
            ) : null}
            {pending === "ask" ? (
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  disabled={stopping}
                  onClick={() => void stopAsk()}
                  className="border-[#efcfd2] text-[#c44d57]"
                >
                  <Square className="size-3.5" aria-hidden="true" />
                  {stopping ? "停止中…" : "停止回答"}
                </Button>
              </div>
            ) : null}

            {error ? (
              <div className="mt-4 flex items-center gap-3 rounded-[14px] bg-[#fff1f1] px-4 py-3 text-sm font-medium text-[#d94b54]">
                <p className="min-w-0 flex-1">{error}</p>
                {query.trim() ? (
                  <Button variant="secondary" onClick={() => void ask(query)}>
                    重试
                  </Button>
                ) : null}
              </div>
            ) : null}

            {answer ? (
              <article className="room-ai-answer">
                <h3>
                  <span className="room-ai-answer-icon" aria-hidden="true">
                    <AssistantBotAvatar mood="idle" size={32} />
                  </span>
                  回答
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-pretty text-sm leading-7 text-[#53657b]">
                  {answer.text}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  {sharing.notice ? (
                    <p role="status" className="text-xs text-[#718096]">
                      {sharing.notice}
                    </p>
                  ) : null}
                  <Button
                    variant="secondary"
                    disabled={
                      !canSend || sharing.sending || !answer.text.trim() || Boolean(pending)
                    }
                    onClick={() =>
                      void sharing.share(`【提问】${submittedQuestion}\n【回答】${answer.text}`)
                    }
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    {sharing.sending ? "发送中…" : "发送到聊天"}
                  </Button>
                </div>
                {answer.sources.length ? (
                  <div className="mt-3 space-y-2 border-t border-[#e2ebf5] pt-3">
                    {roomQuestionSources(answer, roomId).map((source, index) => (
                      <div
                        key={`${source.recordingId ?? source.segmentId}-${source.startMs}-${index}`}
                        className="flex items-center gap-2 rounded-[12px] bg-[#f3f7fc] px-3 py-2"
                      >
                        <button
                          type="button"
                          disabled={!source.filePath}
                          onClick={() =>
                            source.filePath &&
                            onOpenResult({ filePath: source.filePath, startMs: source.startMs })
                          }
                          className="block min-w-0 flex-1 text-left disabled:cursor-default"
                        >
                          <strong className="block text-xs text-[#3974d8]">
                            {formatRoomSourceTime(source)}
                          </strong>
                          <span className="mt-0.5 block text-xs leading-5 text-[#718096]">
                            {source.quote}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="rounded-lg p-2 text-[#3974d8] hover:bg-[#e3efff] disabled:opacity-40"
                          disabled={
                            !canSend || sharing.sending || Boolean(pending) || !source.quote.trim()
                          }
                          aria-label="发送相关记录到聊天"
                          title="发送相关记录到聊天"
                          onClick={() =>
                            void sharing.share(
                              `【相关记录】${formatRoomSourceTime(source)}\n${source.quote}`,
                            )
                          }
                        >
                          <Send className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </article>
            ) : null}

            {!isDictating && questionHistory.length ? (
              <details className="room-question-history" aria-label="最近提问" key={String(isOpen)}>
                <summary>
                  <History aria-hidden="true" />
                  最近提问 · {questionHistory.length}
                </summary>
                <div>
                  {questionHistory.map((entry) => (
                    <div key={entry.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        key={entry.id}
                        disabled={Boolean(pending) || sharing.sending}
                        onClick={() => {
                          setQuery("");
                          setSubmittedQuestion(entry.question);
                          setAnswer({
                            ...entry.answer,
                            sources: roomQuestionSources(entry.answer, roomId),
                          });
                          setError(undefined);
                          sharing.clearNotice();
                        }}
                      >
                        <span>{entry.question}</span>
                        <time dateTime={entry.createdAt}>
                          {new Date(entry.createdAt).toLocaleString("zh-CN", {
                            month: "numeric",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </button>
                      <button
                        type="button"
                        aria-label={`删除提问：${entry.question}`}
                        title="删除提问"
                        disabled={Boolean(pending) || sharing.sending}
                        style={{ flex: "0 0 30px", padding: 6 }}
                        onClick={() => {
                          const next = questionHistory.filter((item) => item.id !== entry.id);
                          try {
                            window.localStorage.setItem(
                              roomQuestionHistoryKey(roomId),
                              JSON.stringify(next),
                            );
                            setQuestionHistory(next);
                          } catch {
                            setError("未能删除这条提问，请重试。");
                          }
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
};
