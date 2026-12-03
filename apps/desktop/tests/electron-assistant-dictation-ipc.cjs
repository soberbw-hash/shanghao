/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, console, setTimeout, clearTimeout */
const { app, BrowserWindow } = require("electron");
const assert = require("node:assert/strict");
const { access, readFile } = require("node:fs/promises");
const path = require("node:path");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "assistant-dictation");
require("tsx/cjs");
const { registerAssistantDictationIpc } = require("../src/main/assistant-dictation-ipc.ts");
const { IPC_CHANNELS } = require("../../../packages/shared/src/constants/ipc.ts");

const deadline = setTimeout(() => app.exit(1), 20_000);
app.whenReady().then(async () => {
  const newWindow = () =>
    new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  const main = newWindow();
  const stranger = newWindow();
  const channels = IPC_CHANNELS.ai;
  const audio = [0x1a, 0x45, 0xdf, 0xa3, 0x01];
  let clip;
  let enterProvider;
  registerAssistantDictationIpc(() => main, async (file, duration, signal) => {
    clip = file;
    assert.deepEqual([...await readFile(file)], audio);
    enterProvider?.();
    if (duration === 750) {
      await new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(Error("test_cancelled")), { once: true });
      });
    }
    return "  已转写问题  ";
  }, (request, _signal, prepareAudioFile) => {
    if (request.durationMs === 900) {
      assert.deepEqual([...request.audio], audio);
      return Promise.resolve("  内存转写  ");
    }
    if (request.durationMs === 950) {
      return prepareAudioFile().then(async (file) => {
        clip = file;
        assert.deepEqual([...await readFile(file)], audio);
        return "  本地短句转写  ";
      });
    }
    return undefined;
  });
  try {
    await Promise.all([main.loadURL("data:text/html,main"), stranger.loadURL("data:text/html,secondary")]);
    const request = (window, id, duration, bytes = audio) =>
      window.webContents.executeJavaScript(`require('electron').ipcRenderer.invoke(
        ${JSON.stringify(channels.transcribeAssistantInput)},
        {id: ${JSON.stringify(id)}, durationMs: ${duration}, audio: Uint8Array.from(${JSON.stringify(bytes)})})`);
    const cancel = (id) =>
      main.webContents.executeJavaScript(`require('electron').ipcRenderer.invoke(
        ${JSON.stringify(channels.cancelAssistantInput)}, ${JSON.stringify(id)})`);
    const id = "12345678-d326-413d-9f76-e5fbfe93fd41";
    await assert.rejects(request(stranger, id, 1000), /assistant_dictation_forbidden/);
    await assert.rejects(request(main, id, 1000, [1, 2, 3, 4, 5]), /assistant_dictation_invalid_audio/);
    assert.equal(await request(main, id, 900), "内存转写");
    assert.equal(clip, undefined);
    assert.equal(await request(main, id, 950), "本地短句转写");
    await assert.rejects(access(path.dirname(clip)), { code: "ENOENT" });
    assert.equal(await request(main, id, 1000), "已转写问题");
    await assert.rejects(access(path.dirname(clip)), { code: "ENOENT" });
    const providerEntered = new Promise((resolve) => { enterProvider = resolve; });
    const pending = assert.rejects(request(main, id, 750), /test_cancelled/);
    await providerEntered;
    await cancel("unrelated");
    await access(clip);
    await cancel(id);
    await pending;
    await assert.rejects(access(path.dirname(clip)), { code: "ENOENT" });
    console.log("Assistant dictation validates the sender and clip, cancels by id and removes temporary audio.");
  } catch (error) {
    console.error(error);
    app.exit(1);
    return;
  } finally {
    clearTimeout(deadline);
    stranger.destroy();
    main.destroy();
  }
  app.quit();
});
