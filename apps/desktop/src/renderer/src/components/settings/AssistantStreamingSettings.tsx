import { useEffect, useState } from "react";
import { AudioLines } from "lucide-react";
import type { AppSettings } from "@private-voice/shared";
import {
  ASSISTANT_STREAMING_MODELS,
  DEFAULT_ASSISTANT_STREAMING_MODEL,
  type AssistantStreamingModelId,
  type AssistantStreamingModelStatus,
} from "@private-voice/shared/constants/assistant-streaming";

export function useAssistantStreamingDownloads(active: boolean) {
  const [status, setStatus] = useState<AssistantStreamingModelStatus>();
  const [downloading, setDownloading] = useState<AssistantStreamingModelId>();
  const [message, setMessage] = useState("");
  const api = window.desktopApi.ai;
  const installing = Object.values(status ?? {}).includes("installing");

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    const refresh = () => {
      void api
        .getAssistantStreamingStatus?.()
        .then((snapshot) => {
          if (!disposed) setStatus(snapshot);
        })
        .catch(() => {
          if (!disposed) setStatus(undefined);
        });
    };
    refresh();
    window.addEventListener("focus", refresh);
    const interval = installing ? window.setInterval(refresh, 1500) : undefined;
    return () => {
      disposed = true;
      window.removeEventListener("focus", refresh);
      window.clearInterval(interval);
    };
  }, [active, api, installing]);

  async function download(id: AssistantStreamingModelId) {
    if (!status || downloading || status[id] !== "missing") return;
    setMessage("");
    setDownloading(id);
    try {
      await api.installAssistantStreamingModel(id);
      setStatus((previous) => previous && { ...previous, [id]: "ready" });
    } catch {
      setMessage("下载失败，请稍后重试。");
    } finally {
      setDownloading(undefined);
    }
  }
  return { status, downloading, message, download };
}

export function AssistantStreamingPicker({
  model = DEFAULT_ASSISTANT_STREAMING_MODEL,
  status,
  onChange,
}: {
  model?: AssistantStreamingModelId;
  status?: AssistantStreamingModelStatus;
  onChange: (patch: Partial<AppSettings>) => Promise<void> | void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <fieldset className="ai-model-provider-panel" aria-labelledby="assistant-streaming-title">
      <div className="ai-provider-row">
        <header className="ai-provider-heading">
          <span className="ai-provider-icon">
            <AudioLines size={17} aria-hidden="true" />
          </span>
          <div>
            <h4 id="assistant-streaming-title">实时听写</h4>
            <p>用于语音输入聊天消息和向 AI 助手提问。</p>
          </div>
        </header>
        <div className="ai-provider-controls">
          <div className="ai-provider-control-row">
            <label className="ai-provider-field">
              <span>本地听写模型</span>
              <select
                value={model}
                disabled={!status || saving}
                onChange={async (event) => {
                  const id = event.currentTarget.value as AssistantStreamingModelId;
                  if (status?.[id] !== "ready") return;
                  setSaving(true);
                  try {
                    await onChange({ assistantStreamingModel: id });
                  } catch {
                    /* The settings page shows the save error. */
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {ASSISTANT_STREAMING_MODELS.map(({ id, name }) => (
                  <option key={id} value={id} disabled={status?.[id] !== "ready" && id !== model}>
                    {name}
                    {status && status[id] !== "ready" ? " · 未就绪" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
    </fieldset>
  );
}

export function AssistantStreamingDownloads({
  status,
  downloading,
  message,
  download,
}: ReturnType<typeof useAssistantStreamingDownloads>) {
  return (
    <>
      {ASSISTANT_STREAMING_MODELS.map(({ id, name, sizeMb }) => {
        const state = status?.[id];
        const pending = state === "installing" || downloading === id;
        return (
          <li className="ai-download-row" key={id}>
            <span className="ai-download-identity">
              <strong>{name}</strong>
              <small>实时听写 · 中英双语 · {sizeMb} MB</small>
            </span>
            <span className={state === "ready" ? "ai-download-installed" : "ai-download-status"}>
              {pending ? "下载中…" : state === "ready" ? "已安装" : state ? "未下载" : "未读取到"}
            </span>
            <span className="ai-download-actions">
              {state === "missing" && !pending ? (
                <button
                  type="button"
                  aria-label={`下载 ${name}`}
                  disabled={!!downloading}
                  onClick={() => void download(id)}
                >
                  下载
                </button>
              ) : null}
            </span>
          </li>
        );
      })}
      {message ? (
        <li className="ai-download-error" role="alert">
          {message}
        </li>
      ) : null}
    </>
  );
}
