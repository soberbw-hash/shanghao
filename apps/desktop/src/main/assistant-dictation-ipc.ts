import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { IPC_CHANNELS, type DesktopApi } from "@private-voice/shared";
import { ASSISTANT_DICTATION } from "@private-voice/shared/constants/assistant-dictation";
import { ASSISTANT_QUESTION_MAX_CHARS } from "@private-voice/shared/constants/assistant-question";

type DictationRequest = Parameters<DesktopApi["ai"]["transcribeAssistantInput"]>[0];

export function registerAssistantDictationIpc(
  getWindow: () => BrowserWindow | null,
  transcribe: (file: string, durationMs: number, signal: AbortSignal) => Promise<string>,
  transcribeInMemory?: (
    request: DictationRequest,
    signal: AbortSignal,
    prepareAudioFile: () => Promise<string>,
  ) => Promise<string> | undefined,
  cancelStreaming?: (id: unknown) => void,
): void {
  let active: { id: string; abort: AbortController } | undefined;
  const assertMainFrame = (event: IpcMainInvokeEvent) => {
    const contents = getWindow()?.webContents;
    if (
      !contents ||
      contents.isDestroyed() ||
      contents !== event.sender ||
      event.senderFrame !== contents.mainFrame
    ) {
      throw new Error("assistant_dictation_forbidden");
    }
  };

  ipcMain.handle(IPC_CHANNELS.ai.cancelAssistantInput, (event, id: unknown) => {
    assertMainFrame(event);
    cancelStreaming?.(id);
    if (active && active.id === id) active.abort.abort();
  });
  ipcMain.handle(
    IPC_CHANNELS.ai.transcribeAssistantInput,
    async (event, request: DictationRequest): Promise<string> => {
      assertMainFrame(event);
      if (
        !request ||
        typeof request.id !== "string" ||
        !/^[a-f0-9-]{36}$/i.test(request.id) ||
        !Number.isInteger(request.durationMs) ||
        request.durationMs < 250 ||
        request.durationMs > 30_000 ||
        !(request.audio instanceof Uint8Array) ||
        request.audio.byteLength < 5 ||
        request.audio.byteLength > 512 * 1024 ||
        request.audio[0] !== 0x1a ||
        request.audio[1] !== 0x45 ||
        request.audio[2] !== 0xdf ||
        request.audio[3] !== 0xa3
      ) {
        throw new Error("assistant_dictation_invalid_audio");
      }
      active?.abort.abort();
      const job = { id: request.id, abort: new AbortController() };
      active = job;
      const stop = () => job.abort.abort();
      const sender = event.sender;
      sender.once("destroyed", stop);
      sender.once("render-process-gone", stop);
      const signal = AbortSignal.any([
        job.abort.signal,
        AbortSignal.timeout(ASSISTANT_DICTATION.timeoutMs),
      ]);
      let directory: string | undefined;
      const prepareAudioFile = async () => {
        signal.throwIfAborted();
        directory = await mkdtemp(path.join(tmpdir(), "shanghao-dictation-"));
        const file = path.join(directory, "question.webm");
        signal.throwIfAborted();
        await writeFile(file, request.audio, { flag: "wx", mode: 0o600 });
        signal.throwIfAborted();
        return file;
      };
      try {
        const immediate = transcribeInMemory?.(request, signal, prepareAudioFile);
        const text = await (immediate ??
          transcribe(await prepareAudioFile(), request.durationMs, signal));
        signal.throwIfAborted();
        return text.trim().slice(0, ASSISTANT_QUESTION_MAX_CHARS);
      } finally {
        if (active === job) active = undefined;
        sender.removeListener("destroyed", stop);
        sender.removeListener("render-process-gone", stop);
        if (directory) {
          await rm(path.join(directory, "question.webm"), { force: true });
          await rmdir(directory);
        }
      }
    },
  );
}
