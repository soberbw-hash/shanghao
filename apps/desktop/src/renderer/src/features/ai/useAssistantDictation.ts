import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { captureAssistantSpeech, type AssistantMicrophone } from "./captureAssistantSpeech";
import { streamAssistantSpeech } from "./streamAssistantSpeech";

type DictationStage = "opening" | "listening" | "transcribing" | "typing";
type DictationOrigin = "on-open" | "manual";
const desktopBridgeNotice = "语音输入组件尚未加载。请从托盘退出上号，再打开开发版。";
type DictationJob = {
  id: string;
  abort: AbortController;
  timer?: number;
  finish?: () => void;
};

const dictationError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : "";
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "麦克风权限未开启，可以先用键盘提问。";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "未找到麦克风，可以先用键盘提问。";
  }
  if (message.includes("No handler registered")) return desktopBridgeNotice;
  if (message.includes("account_session_expired")) {
    return "登录后可使用内置云端转写，也可以先用键盘提问。";
  }
  if (
    message.includes("cloud_asr_not_configured") ||
    message.includes("cloud_asr_backend_upgrade_required")
  ) {
    return "内置云端转写暂不可用，可以先用键盘提问。";
  }
  if (message.includes("custom_asr_not_configured")) {
    return "请在 AI 功能里配置语音 API，或切到内置云端。";
  }
  if (/TimeoutError|timed out|asr_timeout|assistant_dictation_timeout/i.test(message)) {
    return "语音识别响应超时，可以重试或直接输入。";
  }
  if (
    message.includes("runtime_unavailable") ||
    message.includes("assistant_dictation_unavailable")
  ) {
    return "本地转写尚未就绪，可在 AI 功能里切到内置云端。";
  }
  return "这次语音转写未完成，可以重试或直接输入。";
};

export function useAssistantDictation(
  enabled: boolean,
  microphone: AssistantMicrophone | undefined,
  onText: (text: string, origin: DictationOrigin) => void,
  mode: "assistant" | "chat" = "assistant",
) {
  const [stage, setStage] = useState<DictationStage>("typing");
  const [notice, setNotice] = useState<string>();
  const [liveText, setLiveText] = useState("");
  const wave = useRef<HTMLSpanElement>(null);
  const active = useRef<DictationJob | undefined>(undefined);
  const microphoneRef = useRef(microphone);
  const onTextRef = useRef(onText);
  useLayoutEffect(() => {
    onTextRef.current = onText;
    microphoneRef.current = microphone;
  }, [microphone, onText]);

  const cancel = useCallback(() => {
    const job = active.current;
    if (!job) return;
    active.current = undefined;
    window.clearTimeout(job.timer);
    job.abort.abort();
    void window.desktopApi.ai.cancelAssistantInput?.(job.id).catch(() => undefined);
  }, []);

  const typeInstead = useCallback(() => {
    cancel();
    setNotice(undefined);
    setLiveText("");
    setStage("typing");
  }, [cancel]);

  const start = useCallback(
    (origin: DictationOrigin) => {
      cancel();
      setNotice(undefined);
      setLiveText("");
      if (typeof window.desktopApi.ai.transcribeAssistantInput !== "function") {
        setNotice(desktopBridgeNotice);
        setStage("typing");
        return;
      }
      const job: DictationJob = { id: crypto.randomUUID(), abort: new AbortController() };
      active.current = job;
      setStage("opening");
      job.timer = window.setTimeout(() => {
        if (active.current !== job) return;
        cancel();
        setStage("typing");
        setNotice("麦克风连接超时，可以先用键盘输入。");
      }, 8_000);
      void (async () => {
        try {
          const streaming = streamAssistantSpeech(job.id, job.abort.signal, (text) => {
            if (active.current === job) setLiveText(text);
          });
          const clip = await captureAssistantSpeech(
            microphoneRef.current ?? {},
            job.abort.signal,
            (finish) => {
              window.clearTimeout(job.timer);
              job.finish = finish;
              setStage("listening");
            },
            (level) => wave.current?.style.setProperty("--dictation-level", level.toFixed(3)),
            streaming?.push,
          );
          if (active.current !== job) return;
          if (!clip) {
            setNotice("还没听到声音，可以再说一次或直接输入。");
            return;
          }
          setStage("transcribing");
          let result = await streaming?.finish();
          if (active.current !== job) return;
          if (!result?.trim()) {
            setLiveText("");
            const audio = new Uint8Array(await clip.audio.arrayBuffer());
            if (active.current !== job) return;
            result = await window.desktopApi.ai.transcribeAssistantInput({
              id: job.id,
              audio,
              durationMs: clip.durationMs,
            });
          }
          if (active.current !== job) return;
          const text = result.trim();
          if (text) onTextRef.current(text, origin);
          else setNotice("没能识别出文字，可以再说一次或直接输入。");
        } catch (error) {
          if (active.current === job) setNotice(dictationError(error));
        } finally {
          if (active.current === job) {
            cancel();
            setLiveText("");
            setStage("typing");
          }
        }
      })();
    },
    [cancel],
  );

  useLayoutEffect(() => {
    if (!enabled) {
      typeInstead();
      return;
    }
    if (mode === "assistant") start("on-open");
    const onVisibility = () => {
      if (document.visibilityState !== "visible" && active.current) typeInstead();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      cancel();
    };
  }, [cancel, enabled, mode, start, typeInstead]);

  return {
    stage,
    notice,
    liveText,
    wave,
    start: () => start("manual"),
    typeInstead,
    finish: () => active.current?.finish?.(),
  };
}
