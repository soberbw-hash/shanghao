import {
  app,
  ipcMain,
  utilityProcess,
  type BrowserWindow,
  type IpcMainInvokeEvent,
  type UtilityProcess,
} from "electron";
import path from "node:path";
import { IPC_CHANNELS } from "@private-voice/shared";
import {
  DEFAULT_ASSISTANT_STREAMING_MODEL,
  isAssistantStreamingModel,
  type AssistantStreamingChunk,
  type AssistantStreamingModelId,
} from "@private-voice/shared/constants/assistant-streaming";
import { ASSISTANT_QUESTION_MAX_CHARS } from "@private-voice/shared/constants/assistant-question";
import { assistantStreamingModels } from "./assistant-streaming-models";
import type { StreamingCommand, StreamingReply } from "./assistant-streaming-worker";

export function registerAssistantStreamingIpc(
  getWindow: () => BrowserWindow | null,
  getModel: () => AssistantStreamingModelId | undefined,
  models = assistantStreamingModels(
    path.join(app.getPath("appData"), "shanghao-models", "assistant-streaming"),
  ),
) {
  let worker: UtilityProcess | undefined;
  let loadedModel: AssistantStreamingModelId | undefined;
  let active: { id: string; sampleRate?: number; samples: number; close: () => void } | undefined;
  let nextRequest = 0;
  let idle: NodeJS.Timeout | undefined;
  const pending = new Map<number, (reply?: StreamingReply) => void>();
  const automaticallyAttempted = new Set<AssistantStreamingModelId>();

  function stopWorker() {
    clearTimeout(idle);
    const previous = worker;
    worker = undefined;
    loadedModel = undefined;
    for (const complete of pending.values()) complete();
    previous?.kill();
  }

  function send(command: StreamingCommand): Promise<StreamingReply | undefined> {
    const target = worker;
    if (!target) return Promise.resolve(undefined);
    const request = ++nextRequest;
    return new Promise((resolve) => {
      const timeout = setTimeout(stopWorker, 4_000);
      const complete = (reply?: StreamingReply) => {
        clearTimeout(timeout);
        pending.delete(request);
        resolve(reply?.failed ? undefined : reply);
      };
      pending.set(request, complete);
      try {
        target.postMessage({ ...command, request });
      } catch {
        complete();
      }
    });
  }

  function cancel(id?: string) {
    if (!active || (id !== undefined && active.id !== id)) return;
    const current = active;
    active = undefined;
    current.close();
    void send({ action: "cancel", id: current.id });
    idle = setTimeout(stopWorker, 2 * 60_000);
  }

  function assertMainFrame(event: IpcMainInvokeEvent) {
    const contents = getWindow()?.webContents;
    if (
      !contents ||
      contents.isDestroyed() ||
      event.sender !== contents ||
      event.senderFrame !== contents.mainFrame
    ) {
      throw Error("assistant_streaming_forbidden");
    }
  }

  function textOf(reply?: StreamingReply) {
    return reply?.result?.trim().slice(0, ASSISTANT_QUESTION_MAX_CHARS);
  }

  const channels = IPC_CHANNELS.ai;
  ipcMain.handle(channels.getAssistantStreamingStatus, (event) => {
    assertMainFrame(event);
    return models.status();
  });
  ipcMain.handle(channels.installAssistantStreamingModel, (event, model: unknown) => {
    assertMainFrame(event);
    if (!isAssistantStreamingModel(model)) throw Error("assistant_streaming_invalid_model");
    return models.install(model);
  });
  ipcMain.handle(channels.startAssistantStreaming, async (event, id: unknown) => {
    assertMainFrame(event);
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) return false;
    cancel();
    clearTimeout(idle);
    const sender = event.sender;
    const onGone = () => cancel(id);
    const deadline = setTimeout(onGone, 35_000);
    const job = {
      id,
      samples: 0,
      close: () => {
        clearTimeout(deadline);
        sender.removeListener("destroyed", onGone);
        sender.removeListener("render-process-gone", onGone);
      },
    };
    active = job;
    sender.once("destroyed", onGone);
    sender.once("render-process-gone", onGone);
    const model = getModel() ?? DEFAULT_ASSISTANT_STREAMING_MODEL;
    if (!(await models.isReady(model))) {
      if (!automaticallyAttempted.has(model)) {
        automaticallyAttempted.add(model);
        void models.install(model).catch(() => undefined);
      }
      cancel(id);
      return false;
    }
    if (active !== job) return false;
    if (!worker || loadedModel !== model) {
      stopWorker();
      const instance = utilityProcess.fork(
        path.join(__dirname, "assistant-streaming-worker.cjs"),
        [model, models.directory(model)],
        { serviceName: "ShangHao Live Dictation" },
      );
      worker = instance;
      loadedModel = model;
      instance.on("message", (reply: StreamingReply) => {
        if (worker === instance) pending.get(reply.request)?.(reply);
      });
      const onFailure = () => {
        if (worker === instance) stopWorker();
      };
      instance.on("error", onFailure);
      instance.on("exit", onFailure);
    }
    const started = await send({ action: "start", id });
    if (!started) cancel(id);
    return Boolean(started && active === job);
  });
  ipcMain.handle(channels.pushAssistantStreaming, async (event, chunk: AssistantStreamingChunk) => {
    assertMainFrame(event);
    const current = active;
    if (!current || chunk?.id !== current.id || !worker) return;
    const { samples, sampleRate } = chunk;
    if (
      !Number.isInteger(sampleRate) ||
      sampleRate < 8000 ||
      sampleRate > 192000 ||
      !(samples instanceof Float32Array) ||
      !samples.length ||
      samples.length > 8192 ||
      (current.sampleRate !== undefined && sampleRate !== current.sampleRate) ||
      current.samples + samples.length > sampleRate * 31 ||
      pending.size >= 4 ||
      samples.some((sample) => !Number.isFinite(sample) || Math.abs(sample) > 8)
    ) {
      cancel(current.id);
      return;
    }
    current.sampleRate = sampleRate;
    current.samples += samples.length;
    return textOf(await send({ action: "push", id: current.id, sampleRate, samples }));
  });
  ipcMain.handle(channels.finishAssistantStreaming, async (event, id: unknown) => {
    assertMainFrame(event);
    if (!active || active.id !== id) return;
    const current = active;
    try {
      const reply = await send({ action: "finish", id: current.id });
      if (active === current) return textOf(reply);
    } finally {
      if (active === current) cancel(current.id);
    }
  });
  app.once("will-quit", () => {
    cancel();
    stopWorker();
  });
  return (id: unknown) => {
    if (typeof id === "string") cancel(id);
  };
}
