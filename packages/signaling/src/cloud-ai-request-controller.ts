import type { WebSocket } from "ws";

import type {
  CloudAiCancelMessage,
  CloudAiRequestMessage,
  CloudAiResponseMessage,
  SignalEnvelope,
} from "./protocol";
import { CloudAiService } from "./cloud-ai-service";
import { ASSISTANT_CLOUD_REQUESTS_PER_MINUTE } from "../../shared/src/constants/assistant-question";

type CloudAiLogger = (message: string, context?: Record<string, unknown>) => void;
type CloudAiSender = (message: CloudAiResponseMessage) => void;
interface CloudAiExecutor {
  isConfigured: () => boolean;
  execute: (request: CloudAiRequestMessage, signal?: AbortSignal) => Promise<string>;
}

/** Owns per-socket cloud AI concurrency while the server keeps room authorization. */
export class CloudAiRequestController {
  private readonly inFlight = new WeakMap<
    WebSocket,
    { requestId: string; controller: AbortController }
  >();
  private readonly budget = new Map<string, { since: number; count: number }>();

  constructor(
    private readonly logger?: CloudAiLogger,
    private readonly service: CloudAiExecutor = new CloudAiService(),
  ) {}

  isConfigured(): boolean {
    return this.service.isConfigured();
  }

  handleSignal(
    socket: WebSocket,
    message: SignalEnvelope,
    send: CloudAiSender,
    identity: string,
  ): boolean {
    if (message.type === "cloud_ai_request") {
      void this.handle(socket, message, send, identity);
      return true;
    }
    if (message.type !== "cloud_ai_cancel") return false;
    this.cancel(socket, message);
    return true;
  }

  async handle(
    socket: WebSocket,
    message: CloudAiRequestMessage,
    send: CloudAiSender,
    identity?: string,
  ): Promise<void> {
    if (this.inFlight.has(socket)) {
      send({
        type: "cloud_ai_response",
        roomId: message.roomId,
        peerId: message.peerId,
        requestId: message.requestId,
        ok: false,
        errorCode: "cloud_ai_request_in_progress",
      });
      return;
    }
    if (identity !== undefined && !this.consumeBudget(identity)) {
      send({
        type: "cloud_ai_response",
        roomId: message.roomId,
        peerId: message.peerId,
        requestId: message.requestId,
        ok: false,
        errorCode: "cloud_ai_rate_limited",
      });
      return;
    }

    const controller = new AbortController();
    const active = { requestId: message.requestId, controller };
    this.inFlight.set(socket, active);
    try {
      const content = await this.service.execute(message, controller.signal);
      controller.signal.throwIfAborted();
      if (this.inFlight.get(socket) !== active) return;
      send({
        type: "cloud_ai_response",
        roomId: message.roomId,
        peerId: message.peerId,
        requestId: message.requestId,
        ok: true,
        content,
      });
      this.logResult("cloud AI request completed", message);
    } catch (error) {
      if (this.inFlight.get(socket) !== active) return;
      const reason = controller.signal.aborted
        ? "cloud_ai_cancelled"
        : error instanceof Error
          ? error.message
          : "cloud_ai_unavailable";
      const errorCode = reason.startsWith("cloud_ai_") ? reason : "cloud_ai_unavailable";
      send({
        type: "cloud_ai_response",
        roomId: message.roomId,
        peerId: message.peerId,
        requestId: message.requestId,
        ok: false,
        errorCode,
      });
      this.logResult("cloud AI request failed", message, errorCode);
    } finally {
      if (this.inFlight.get(socket) === active) this.inFlight.delete(socket);
    }
  }

  private consumeBudget(identity: string): boolean {
    const now = Date.now();
    for (const [key, window] of this.budget) {
      if (now - window.since >= 60_000) this.budget.delete(key);
    }
    const current = this.budget.get(identity);
    if (current) {
      if (current.count >= ASSISTANT_CLOUD_REQUESTS_PER_MINUTE) return false;
      current.count++;
      return true;
    }
    if (this.budget.size >= 4096) return false;
    this.budget.set(identity, { since: now, count: 1 });
    return true;
  }

  cancel(socket: WebSocket, message: CloudAiCancelMessage): boolean {
    const active = this.inFlight.get(socket);
    if (!active || active.requestId !== message.requestId) return false;
    active.controller.abort();
    this.logResult("cloud AI request cancelled", message, "cloud_ai_cancelled");
    return true;
  }

  cancelSocket(socket: WebSocket): void {
    const active = this.inFlight.get(socket);
    this.inFlight.delete(socket);
    active?.controller.abort();
  }

  private logResult(
    event: string,
    message: CloudAiRequestMessage | CloudAiCancelMessage,
    errorCode?: string,
  ): void {
    this.logger?.(event, {
      roomId: message.roomId,
      peerId: message.peerId,
      ...("purpose" in message ? { purpose: message.purpose } : {}),
      ...(errorCode ? { errorCode } : {}),
    });
  }
}
