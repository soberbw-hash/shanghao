import {
  AI_FIXED_PROMPT_RULES,
  RECORDING_QUESTION_RULE,
} from "../../shared/src/constants/ai-prompt-template-rules";
import { AI_PROMPT_GUIDANCE } from "../../shared/src/constants/ai-prompt-profiles";
import {
  ASSISTANT_QUESTION_MAX_CHARS,
  isAssistantQuestionRestricted,
} from "../../shared/src/constants/assistant-question";

// Desktop clients send the question and local recording references in a combined prompt.
export function cloudAssistantQuestionPrompt(prompt: string): string {
  const questionMarker = "\n问题：";
  const recording = prompt.startsWith("你是上号的本地语音记忆助手。");
  const referencesMarker = recording ? "\n片段：\n" : "\n可参考的语音片段：\n";
  const marker =
    recording || prompt.startsWith("你是上号房间里的游戏助手。")
      ? prompt.indexOf(questionMarker)
      : -1;
  const payload = marker >= 0 ? prompt.slice(marker + questionMarker.length) : prompt;
  const split = marker >= 0 ? payload.indexOf(referencesMarker) : -1;
  const question = (split < 0 ? payload : payload.slice(0, split)).trim();
  if (
    !question ||
    question.length > ASSISTANT_QUESTION_MAX_CHARS ||
    isAssistantQuestionRestricted(question)
  ) {
    throw new Error("cloud_ai_scope_restricted");
  }
  const referenceLine = recording ? /^[^\s]{1,128}\t\d+\t/u : /^memory-\d+\t/u;
  const references =
    split < 0
      ? []
      : payload
          .slice(split + referencesMarker.length)
          .split("\n")
          .filter((line) => referenceLine.test(line))
          .slice(0, recording ? 16 : 8)
          .map((line) => line.slice(0, 480));
  return [
    AI_PROMPT_GUIDANCE.assistant,
    ...AI_FIXED_PROMPT_RULES.assistant,
    ...(recording ? [RECORDING_QUESTION_RULE] : []),
    JSON.stringify({ question, references }),
  ].join("\n");
}
