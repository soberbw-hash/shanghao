import {
  AI_FIXED_PROMPT_RULES,
  chronicleGameRules,
  chronicleGlossaryRules,
  chronicleOutputRules,
} from "../../shared/src/constants/ai-prompt-template-rules";
import { AI_PROMPT_GUIDANCE } from "../../shared/src/constants/ai-prompt-profiles";
import type { ChronicleGameHint } from "./room-chronicle-game-hint";
import { chronicleSpellingHints } from "./room-chronicle-text";

export const CHRONICLE_SUMMARY_INTERVAL_MS = 180_000;
interface ChronicleSource {
  peerId: string;
  name: string;
  text: string;
  at?: number;
  gameContext?: ChronicleGameHint;
}

/** Each name labels its authenticated microphone, never an inferred subject. */
export function roomChroniclePrompt(sources: readonly ChronicleSource[]): string {
  const contexts = new Map<string, number>();
  const firstAt = sources[0]?.at;
  const data = sources.map(({ peerId, name, text, at, gameContext }, index) => {
    const spellings = chronicleSpellingHints(text);
    const source = {
      sourceId: index + 1,
      peerId,
      name,
      text,
      ...(at !== undefined && firstAt !== undefined
        ? { offsetSeconds: Math.round((at - firstAt) / 1000) }
        : {}),
      ...(spellings.length ? { spellings } : {}),
    };
    if (!gameContext) return source;
    const key = JSON.stringify(gameContext);
    if (!contexts.has(key)) contexts.set(key, contexts.size);
    return { ...source, gameContext: contexts.get(key) };
  });

  return [
    AI_PROMPT_GUIDANCE["room-chronicle"],
    ...AI_FIXED_PROMPT_RULES["room-chronicle"],
    ...(data.some((source) => "spellings" in source) ? [...chronicleGlossaryRules] : []),
    ...(contexts.size
      ? [...chronicleGameRules, `游戏背景：[${[...contexts.keys()].join(",")}]`]
      : []),
    ...chronicleOutputRules,
    "资料：" + JSON.stringify(data),
  ].join("\n");
}
