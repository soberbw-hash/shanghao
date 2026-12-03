import { WebSocket } from "ws";
import type { SignalEnvelope } from "./protocol";
import type { SignalingServerOptions } from "./server";
const MAX_REALTIME_SOCKET_BUFFER_BYTES = 256 * 1024;
const MAX_SOCKET_BUFFER_BYTES = 8 * 1024 * 1024;
const BACKPRESSURE_LOG_INTERVAL_MS = 5_000;
export function createSignalingSender(
  maxPayloadBytes: number,
  logger?: SignalingServerOptions["logger"],
) {
  let droppedRealtimeMessages = 0;
  let lastBackpressureLogAt = 0;
  function send(socket: WebSocket, payload: SignalEnvelope): boolean {
    if (socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      if (socket.bufferedAmount > MAX_SOCKET_BUFFER_BYTES) {
        logger?.("closing slow signaling client", {
          bufferedAmount: socket.bufferedAmount,
          type: payload.type,
        });
        socket.close(1013, "client_backpressure");
        return false;
      }

      const isRealtimePayload = payload.type === "audio_chunk" || payload.type === "screen_frame";
      if (isRealtimePayload && socket.bufferedAmount > MAX_REALTIME_SOCKET_BUFFER_BYTES) {
        droppedRealtimeMessages += 1;
        const now = Date.now();
        if (now - lastBackpressureLogAt >= BACKPRESSURE_LOG_INTERVAL_MS) {
          logger?.("dropping stale realtime payload for slow client", {
            bufferedAmount: socket.bufferedAmount,
            type: payload.type,
            droppedRealtimeMessages: droppedRealtimeMessages,
          });
          lastBackpressureLogAt = now;
        }
        return false;
      }

      const serialized = JSON.stringify(payload);
      if (Buffer.byteLength(serialized, "utf8") > maxPayloadBytes) {
        logger?.("signaling send skipped because payload is too large", {
          type: payload.type,
          payloadBytes: Buffer.byteLength(serialized, "utf8"),
        });
        return false;
      }
      socket.send(serialized);
      return true;
    } catch (error) {
      logger?.("signaling send failed", {
        type: payload.type,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
  return {
    send,
    get droppedRealtimeMessages() {
      return droppedRealtimeMessages;
    },
  };
}
