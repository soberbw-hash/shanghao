import { randomUUID } from "node:crypto";
import { createConnection } from "node:net";
import { RIFTKIT_ID } from "@private-voice/shared";

export const RIFTKIT_PIPE_NAME = "ShangHao.Toolbox.LoL.v1";
const PIPE = `\\\\.\\pipe\\${RIFTKIT_PIPE_NAME}`;
const PROTOCOL = "1.0";
const MAX_REPLY_BYTES = 64 * 1024;
type Command =
  "showWindow" | "focusWindow" | "setTheme" | "getUpdateStatus" | "checkUpdate" | "requestShutdown";
type Result = Record<string, unknown>;
const record = (value: unknown): Result | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Result) : undefined;

export async function withRiftKit<T>(
  pairingToken: string,
  hostVersion: string,
  run: (
    version: string | undefined,
    request: (command: Command, payload?: Result) => Promise<Result>,
    capabilities: readonly unknown[],
  ) => Promise<T>,
  address = PIPE,
): Promise<T> {
  const socket = createConnection(address);
  let pending:
    { id: string; resolve: (result: Result) => void; reject: (error: Error) => void } | undefined;
  let buffer = Buffer.alloc(0);
  const timer = setTimeout(() => socket.destroy(new Error("riftkit_connection_timeout")), 1800);
  socket.on("error", (error) => pending?.reject(error));
  socket.on("close", () => pending?.reject(new Error("riftkit_connection_closed")));
  socket.on("data", (chunk: Buffer) => {
    if (buffer.length + chunk.length > MAX_REPLY_BYTES) {
      socket.destroy(new Error("riftkit_response_too_large"));
      return;
    }
    buffer = Buffer.concat([buffer, chunk]);
    const end = buffer.indexOf(10);
    if (end === -1) return;
    const line = buffer.subarray(0, end).toString("utf8");
    buffer = buffer.subarray(end + 1);
    const request = pending;
    pending = undefined;
    try {
      const reply = record(JSON.parse(line));
      const result = record(reply?.result);
      if (
        !request ||
        reply?.type !== "response" ||
        reply.protocolVersion !== PROTOCOL ||
        reply.requestId !== request.id ||
        reply.success !== true ||
        !result
      )
        throw new Error("riftkit_protocol_rejected");
      request.resolve(result);
    } catch {
      request?.reject(new Error("riftkit_protocol_rejected"));
      socket.destroy();
    }
  });
  const request = (method: Command | "hello", payload = {}) =>
    new Promise<Result>((resolve, reject) => {
      if (pending || socket.destroyed) {
        reject(new Error("riftkit_connection_unavailable"));
        return;
      }
      const id = randomUUID();
      pending = { id, resolve, reject };
      socket.write(
        JSON.stringify({
          protocolVersion: PROTOCOL,
          requestId: id,
          type: "request",
          method,
          payload,
        }) + "\n",
      );
    });
  try {
    const hello = await request("hello", {
      hostId: "com.shanghao.desktop",
      hostVersion,
      nonce: randomUUID(),
      pairingToken,
    });
    if (hello.productId !== RIFTKIT_ID || hello.protocolVersion !== PROTOCOL)
      throw new Error("riftkit_identity_mismatch");
    const capabilities: unknown[] = Array.isArray(hello.capabilities) ? hello.capabilities : [];
    return await run(riftKitVersion(hello.appVersion), request, capabilities);
  } finally {
    clearTimeout(timer);
    socket.destroy();
  }
}

export const riftKitVersion = (value: unknown): string | undefined =>
  typeof value === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value) ? value : undefined;
