import { cloudAiSystemPrompt } from "../../shared/src/constants/ai-prompt-template-rules";
import type { CloudAiRequestMessage } from "./protocol";
import {
  ASSISTANT_ANSWER_MAX_TOKENS,
  isAssistantCodeAnswer,
} from "../../shared/src/constants/assistant-question";
import { cloudAssistantQuestionPrompt } from "./cloud-assistant-question";
import {
  applyAiPromptGuidance,
  RECORDING_PROMPT_PROFILE_IDS,
  type AiPromptOverrides,
} from "../../shared/src/constants/ai-prompt-profiles";

interface CloudAiServiceOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fetcher?: typeof fetch;
  memoryContext?: (roomId: string) => Promise<string>;
  promptOverrides?: Readonly<AiPromptOverrides>;
  fallback?: { apiKey: string; baseUrl: string; model: string };
}

const MAX_RESPONSE_BYTES = 768 * 1024;
export const CLOUD_AI_TASK_TIMEOUT_MS = 80_000;

const normalizeBaseUrl = (value: string): string => {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("cloud_ai_configuration_invalid");
  }
  return url.toString().replace(/\/+$/, "");
};

const readBoundedText = async (response: Response): Promise<string> => {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) throw new Error("cloud_ai_response_too_large");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("cloud_ai_response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
};

const providerErrorCode = (status: number): string => {
  if (status === 401 || status === 403) return "cloud_ai_auth_failed";
  if (status === 402) return "cloud_ai_balance_insufficient";
  if (status === 429) return "cloud_ai_busy";
  if (status >= 500) return "cloud_ai_provider_unavailable";
  return "cloud_ai_request_failed";
};

/** Server-only provider routing. API credentials never enter signaling payloads. */
export class CloudAiService {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly fetcher: typeof fetch;
  private readonly memoryContext?: CloudAiServiceOptions["memoryContext"];
  private readonly promptOverrides: Readonly<AiPromptOverrides>;
  private readonly fallback?: CloudAiServiceOptions["fallback"];
  private fallbackBusy = false;
  private fallbackRetryAfter = 0;
  private readonly fallbackWaiters: Array<() => void> = [];

  constructor(options: CloudAiServiceOptions = {}) {
    this.apiKey =
      options.apiKey?.trim() ??
      process.env.CLOUD_AI_API_KEY?.trim() ??
      process.env.CLOUD_AI_FALLBACK_API_KEY?.trim() ??
      "";
    this.baseUrl = normalizeBaseUrl(
      options.baseUrl?.trim() ||
        process.env.CLOUD_AI_BASE_URL?.trim() ||
        process.env.CLOUD_AI_FALLBACK_BASE_URL?.trim() ||
        "https://open.bigmodel.cn/api/paas/v4",
    );
    this.model =
      options.model?.trim() ||
      process.env.CLOUD_AI_MODEL?.trim() ||
      process.env.CLOUD_AI_FALLBACK_MODEL?.trim() ||
      "glm-4-flash-250414";
    this.fetcher = options.fetcher ?? fetch;
    this.memoryContext = options.memoryContext;
    this.promptOverrides = options.promptOverrides ?? {};
    // The old FALLBACK_* names remain GLM configuration aliases for existing installs.
    // A fallback now requires explicit injection; stale vendor environment keys are ignored.
    const fallback = options.fallback;
    if (fallback?.apiKey.trim() && fallback.model.trim()) {
      this.fallback = {
        apiKey: fallback.apiKey.trim(),
        baseUrl: normalizeBaseUrl(fallback.baseUrl),
        model: fallback.model.trim(),
      };
    }
  }

  isConfigured(): boolean {
    return Boolean((this.apiKey && this.model) || this.fallback);
  }

  async execute(
    request: CloudAiRequestMessage,
    signal?: AbortSignal,
    includeRoomMemory = true,
    roomProfile?: "room-chronicle" | "room-review",
  ): Promise<string> {
    if (request.purpose === "question") {
      request = {
        ...request,
        prompt: applyAiPromptGuidance(
          cloudAssistantQuestionPrompt(request.prompt),
          this.promptOverrides,
          ["assistant"],
        ),
      };
    } else if (request.purpose === "organize") {
      const profileIds = roomProfile ? [roomProfile] : RECORDING_PROMPT_PROFILE_IDS;
      request = {
        ...request,
        prompt: applyAiPromptGuidance(request.prompt, this.promptOverrides, profileIds),
      };
    }
    if (!this.isConfigured()) throw new Error("cloud_ai_not_configured");
    const deadline = AbortSignal.timeout(CLOUD_AI_TASK_TIMEOUT_MS);
    signal = signal ? AbortSignal.any([signal, deadline]) : deadline;
    signal.throwIfAborted();
    const memory =
      includeRoomMemory && this.memoryContext ? await this.memoryContext(request.roomId) : "";
    signal?.throwIfAborted();
    if (memory) request = { ...request, prompt: `${memory}\n\n${request.prompt}` };
    try {
      if (!this.apiKey || !this.model) throw new Error("cloud_ai_not_configured");
      return await this.executeOpenAiCompatible(request, signal);
    } catch (error) {
      // Cancellation and room/memory failures must never start another request.
      signal?.throwIfAborted();
      const retryable =
        error instanceof Error &&
        ([
          "cloud_ai_not_configured",
          "cloud_ai_auth_failed",
          "cloud_ai_balance_insufficient",
          "cloud_ai_busy",
          "cloud_ai_provider_unavailable",
          "cloud_ai_invalid_response",
        ].includes(error.message) ||
          error.name === "TimeoutError" ||
          error instanceof TypeError);
      if (!retryable || !this.fallback) throw error;
      const release = await this.acquireFallback(signal);
      try {
        return await this.executeOpenAiCompatible(request, signal, this.fallback);
      } catch (fallbackError) {
        if (fallbackError instanceof Error && fallbackError.message === "cloud_ai_busy") {
          this.fallbackRetryAfter = Date.now() + 60_000;
        }
        throw fallbackError;
      } finally {
        release();
      }
    }
  }

  private async acquireFallback(signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    if (Date.now() < this.fallbackRetryAfter) throw new Error("cloud_ai_busy");
    if (this.fallbackBusy) {
      if (this.fallbackWaiters.length >= 16) throw new Error("cloud_ai_busy");
      const waiting = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
      await new Promise<void>((resolve, reject) => {
        const remove = () => {
          waiting.removeEventListener("abort", abort);
          const index = this.fallbackWaiters.indexOf(ready);
          if (index >= 0) this.fallbackWaiters.splice(index, 1);
        };
        const ready = () => {
          remove();
          resolve();
        };
        const abort = () => {
          remove();
          reject(waiting.reason);
        };
        this.fallbackWaiters.push(ready);
        waiting.addEventListener("abort", abort, { once: true });
        if (waiting.aborted) abort();
      });
      // The previous owner reserved the slot before waking us. Pass it on if cancelled.
      if (signal.aborted || Date.now() < this.fallbackRetryAfter) {
        this.releaseFallback();
        signal.throwIfAborted();
        throw new Error("cloud_ai_busy");
      }
    } else {
      this.fallbackBusy = true;
    }
    return () => this.releaseFallback();
  }

  private releaseFallback(): void {
    const next = this.fallbackWaiters.shift();
    if (next) next();
    else this.fallbackBusy = false;
  }

  private async executeOpenAiCompatible(
    request: CloudAiRequestMessage,
    signal?: AbortSignal,
    provider = { apiKey: this.apiKey, baseUrl: this.baseUrl, model: this.model },
  ): Promise<string> {
    const isFallback = provider === this.fallback;
    const question = request.purpose === "question";
    const response = await this.fetcher(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          {
            role: "system",
            content: cloudAiSystemPrompt(question, request.useWebSearch),
          },
          { role: "user", content: request.prompt },
        ],
        max_tokens: question ? ASSISTANT_ANSWER_MAX_TOKENS : 3_072,
        response_format: { type: "json_object" },
        ...(!isFallback ? { thinking: { type: "disabled" } } : {}),
        stream: false,
      }),
      signal: signal
        ? AbortSignal.any([
            signal,
            AbortSignal.timeout(!isFallback && this.fallback ? 45_000 : 60_000),
          ])
        : AbortSignal.timeout(60_000),
    });
    const body = await readBoundedText(response);
    if (!response.ok) throw new Error(providerErrorCode(response.status));
    try {
      const payload = JSON.parse(body) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) throw new Error();
      if (question) {
        let answer = content;
        try {
          const decoded = JSON.parse(content) as { text?: unknown };
          if (typeof decoded?.text === "string") answer = decoded.text;
        } catch {
          // The caller handles invalid JSON. Check plain text for code as well.
        }
        if (isAssistantCodeAnswer(answer)) throw new Error("cloud_ai_scope_restricted");
      }
      return content;
    } catch (error) {
      if (error instanceof Error && error.message === "cloud_ai_scope_restricted") throw error;
      // JSON parse errors can contain excerpts from the private provider response.
      // eslint-disable-next-line preserve-caught-error
      throw new Error("cloud_ai_invalid_response");
    }
  }
}
