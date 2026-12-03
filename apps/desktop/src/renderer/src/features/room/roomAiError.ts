import { roomAiErrorMessages } from "./roomAiErrorMessages";
/** Known transport/provider codes only; never expose raw responses or credentials. */
export const roomAiError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);

  return (
    Object.entries(roomAiErrorMessages).find(([code]) => message.includes(code))?.[1] ??
    "这次没有得到结果，请稍后重试。"
  );
};
