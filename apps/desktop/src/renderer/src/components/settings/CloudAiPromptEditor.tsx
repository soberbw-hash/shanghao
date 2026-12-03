import { useId, useState } from "react";
import {
  AI_PROMPT_GUIDANCE_LIMIT,
  type AiPromptOverrides,
  type AiPromptProfileId,
  type CloudAiAdminSnapshot,
} from "@private-voice/shared";
import { ChevronDown } from "lucide-react";
import { Button } from "../base/Button";

const profiles: Record<AiPromptProfileId, { label: string; scope: string }> = {
  "recording-fusion": {
    label: "录音库 · 融合校对",
    scope: "两份文字稿都有时，用于融合校对。原文、说话人和时间轴由录音数据提供。",
  },
  "recording-chunk": {
    label: "录音库 · 分段整理",
    scope: "整理长录音的各个时间段，为整场摘要提供材料。",
  },
  "recording-summary": {
    label: "录音库 · 整场摘要",
    scope: "控制录音详情里那一段摘要怎么写。",
  },
  assistant: {
    label: "上号 AI 助手 · 回答",
    scope: "控制回答的语气、详略和排版。只回答问题，编程、工具调用和生图限制由程序执行。",
  },
  "room-chronicle": {
    label: "房间 · 实时纪事",
    scope: "控制如何把这一批说过的话整理成纪事。分批时机、时间戳和片段编号由程序处理。",
  },
  "room-review": {
    label: "房间 · 每日回顾",
    scope: "控制隔天回顾怎么取舍、分段和收尾。",
  },
};

interface Props {
  entries: CloudAiAdminSnapshot["prompts"];
  busy: boolean;
  save: (id: AiPromptProfileId, guidance: string | null) => Promise<boolean>;
}

export function CloudAiPromptEditor({ entries, busy, save }: Props) {
  const selectId = useId();
  const editorId = useId();
  const [selected, setSelected] = useState<AiPromptProfileId>("recording-summary");
  const [drafts, setDrafts] = useState<AiPromptOverrides>({});
  const [saved, setSaved] = useState<AiPromptProfileId>();
  const entry = entries?.find(({ id }) => id === selected) ?? entries?.[0];
  const value = entry ? (drafts[entry.id] ?? entry.guidance) : "";
  const fieldClass = "w-full min-w-0 rounded-xl border border-[#d9e6f7] bg-white px-3 py-2 text-sm";

  return (
    <details className="group rounded-xl border border-[#d9e6f7] px-3 py-2.5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium">
        AI 提示词
        <ChevronDown aria-hidden="true" size={16} className="group-open:rotate-180" />
      </summary>
      {!entry ? (
        <p className="mt-3 text-sm text-[#526985]">当前服务器版本尚未提供提示词管理。</p>
      ) : (
        <form
          aria-label="编辑 AI 提示词"
          className="mt-3 space-y-3 text-sm"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !value.trim() || value.trim() === entry.guidance) return;
            if (
              await save(entry.id, value.trim() === entry.defaultGuidance ? null : value.trim())
            ) {
              setDrafts((previous) => {
                const next = { ...previous };
                delete next[entry.id];
                return next;
              });
              setSaved(entry.id);
            }
          }}
        >
          <label htmlFor={selectId} className="sr-only">
            选择提示词
          </label>
          <select
            id={selectId}
            className={fieldClass}
            value={entry.id}
            disabled={busy}
            onChange={(event) => {
              setSelected(event.target.value as AiPromptProfileId);
              setSaved(undefined);
            }}
          >
            {entries?.map(({ id }) => (
              <option key={id} value={id}>
                {profiles[id].label}
              </option>
            ))}
          </select>
          <p className="text-[#526985]">{profiles[entry.id].scope}</p>
          <label htmlFor={editorId} className="sr-only">
            提示词内容
          </label>
          <textarea
            id={editorId}
            className={`${fieldClass} resize-y leading-relaxed`}
            value={value}
            rows={7}
            maxLength={AI_PROMPT_GUIDANCE_LIMIT}
            disabled={busy}
            onChange={(event) => {
              setDrafts({ ...drafts, [entry.id]: event.target.value });
              setSaved(undefined);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={busy || !value.trim() || value.trim() === entry.guidance}
            >
              保存提示词
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || value === entry.defaultGuidance}
              onClick={() => {
                setDrafts({ ...drafts, [entry.id]: entry.defaultGuidance });
                setSaved(undefined);
              }}
            >
              载入默认提示词
            </Button>
            <span className="ml-auto text-xs text-[#526985]">
              {value.length} / {AI_PROMPT_GUIDANCE_LIMIT}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#526985]" role="status">
            {saved === entry.id ? "已保存。" : ""}
            保存后对该服务器后续的生成生效。此设备的本地和自定义文字模型也使用同步后的提示词。
          </p>
          <details className="rounded-xl border border-[#d9e6f7] px-3 py-2 text-[#526985]">
            <summary className="cursor-pointer">查看固定提示词和输出规则</summary>
            <p className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed">
              {entry.fixedRules}
            </p>
          </details>
          <p className="text-xs leading-relaxed text-[#526985]">
            原始语音转文字由识别模型完成。本地录音识别还可使用当前游戏和游戏词表提供的专名。
          </p>
        </form>
      )}
    </details>
  );
}
