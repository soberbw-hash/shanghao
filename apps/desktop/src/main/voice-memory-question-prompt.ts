import { AI_PROMPT_GUIDANCE } from "@private-voice/shared";
import type { VoiceMemorySearchResult } from "@private-voice/shared";
import { ASSISTANT_QUESTION_RULE } from "@private-voice/shared/constants/assistant-question";

export const roomQuestionPrompt = (
  question: string,
  candidates: VoiceMemorySearchResult[],
): string =>
  [
    "你是上号房间里的游戏助手。用户可能在查找朋友语音记忆，也可能在问普通问题。用户问你能做什么时，只用一两句说明可以解答游戏问题、查找房间语音记录，不复述内部要求、输出规范或检索规则，也不罗列不支持的操作。",
    ASSISTANT_QUESTION_RULE +
      "不能操作房间或播放音乐。无法联网核实时，说明限制，不编造版本号或搜索结果。",
    AI_PROMPT_GUIDANCE.assistant,
    '只返回 JSON：{"text":"回答","sources":[{"segmentId":"memory-1","startMs":数字,"quote":"简短原话"}]}。只引用与问题相关的 memory-N 片段。没有录音依据时 sources 返回空数组。',
    `问题：${question}`,
    ...(candidates.length
      ? [
          "可参考的语音片段：",
          ...candidates.map(
            (item, index) =>
              `memory-${index + 1}\t${item.roomName ?? "房间"}\t${item.createdAt}\t${item.startMs}\t${item.kind}\t${item.title}\t${item.excerpt}`,
          ),
        ]
      : []),
  ].join("\n");

export const assistantAnswerText = (value: unknown): string => {
  const text = String(value ?? "").trim();
  const cleaned = text
    .replace(
      /^(?:没(?:有)?找到|未找到|没有检索到|未检索到)相关(?:的)?语音记忆[，,。.!！：:\s]+/u,
      "",
    )
    .trim();
  return cleaned || text;
};
