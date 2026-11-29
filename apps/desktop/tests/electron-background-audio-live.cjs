/* global require, process, console, setTimeout, clearTimeout, performance */
/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const assert = require("node:assert/strict");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "background-audio-live");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitUntil(check, milliseconds, message) {
  const started = performance.now();
  while (performance.now() - started < milliseconds) {
    if (await check()) return performance.now() - started;
    await wait(45);
  }
  assert.fail(message);
}
const deadline = setTimeout(() => app.exit(1), 40000);
app.whenReady().then(async () => {
  const { NativeChatMixBackend, SettingsStore, registerBackgroundAudioIpc } = require(
    path.resolve("../../artifacts/chat-mix-native/chat-mix-core.cjs"),
  );
  const view = new BrowserWindow({
    show: false,
    width: 1000,
    height: 800,
    webPreferences: {
      preload: path.resolve("dist-electron/preload/index.cjs"),
      backgroundThrottling: false,
    },
  });
  ipcMain.handle("app:write-log", () => undefined);
  const executable = path.resolve("resources/native/ShangHao.ChatMix.exe");
  const probe = new NativeChatMixBackend(executable);
  let target,
    service,
    writes = 0;
  const faults = [];
  class ScopedBackend extends NativeChatMixBackend {
    async list() {
      return target
        ? (await super.list()).filter(
            (session) =>
              session.deviceId === target.deviceId &&
              session.instanceId === target.instanceId &&
              session.processId === target.processId,
          )
        : [];
    }
    async change(session, ...args) {
      assert(
        target &&
          session.deviceId === target.deviceId &&
          session.instanceId === target.instanceId &&
          session.processId === target.processId,
        "refusing non-fixture audio writes",
      );
      writes++;
      return super.change(session, ...args);
    }
  }
  try {
    const settings = new SettingsStore(undefined, app.getPath("userData"));
    await settings.load();
    service = registerBackgroundAudioIpc(() => view, settings, {
      executable,
      backend: new ScopedBackend(executable),
      ownProcesses: () => new Set([process.pid]),
      onFault: (stage, reason) => faults.push({ stage, reason }),
    });
    await view.loadFile(path.resolve("../../artifacts/native-ui/background-audio.static.html"));
    await view.webContents.executeJavaScript(
      `window.syntheticContext=new AudioContext();window.syntheticOsc=syntheticContext.createOscillator();window.syntheticGain=syntheticContext.createGain();syntheticGain.gain.value=0.0001;syntheticOsc.connect(syntheticGain);syntheticGain.connect(syntheticContext.destination);syntheticOsc.start();syntheticContext.resume();window.backgroundAudioFixture.speaking(false);`,
    );
    await waitUntil(
      async () => {
        const owned = new Set(app.getAppMetrics().map((metric) => metric.pid));
        target = (await probe.list()).find(
          (session) => owned.has(session.processId) && session.volume > 0,
        );
        return Boolean(target);
      },
      4_000,
      "isolated synthetic audio session missing; no writes allowed",
    );
    const currentVolume = async () =>
      (await probe.list()).find(
        (session) =>
          session.instanceId === target.instanceId &&
          session.deviceId === target.deviceId &&
          session.processId === target.processId,
      )?.volume;
    const toggle = () =>
      view.webContents.executeJavaScript(
        `document.querySelector('[aria-label="平滑背景声音"]').click()`,
      );
    const enabled = () =>
      view.webContents.executeJavaScript(
        `document.querySelector('[aria-label="平滑背景声音"]').getAttribute('aria-pressed') === 'true'`,
      );
    await waitUntil(enabled, 1_000, "background audio balance should be enabled by default");
    await view.webContents.executeJavaScript(
      `window.backgroundAudioFixture.speaking(true);setTimeout(()=>window.backgroundAudioFixture.speaking(false),50)`,
    );
    await wait(650);
    assert.equal(writes, 0, "a brief speech edge must not adjust the Windows volume");
    await view.webContents.executeJavaScript(`window.backgroundAudioFixture.speaking(true)`);
    const attackMs = await waitUntil(
      async () => (await currentVolume()) < target.volume * 0.82,
      1_250,
      "sustained speech did not reduce the real Windows session volume",
    );
    // The renderer receives the new state on the next heartbeat.
    await waitUntil(
      () =>
        view.webContents.executeJavaScript(
          `document.querySelector('[data-audio-setting="background-balance"] small').textContent === '正在降低背景音量'`,
        ),
      1_000,
      "actual attenuation is not shown in the switch",
    );
    const restored = async () => Math.abs((await currentVolume()) - target.volume) < 0.0001;
    await view.webContents.executeJavaScript(`window.backgroundAudioFixture.speaking(false)`);
    await waitUntil(restored, 4_500, "silence did not restore the synthetic session");
    await view.webContents.executeJavaScript(`window.backgroundAudioFixture.speaking(true)`);
    await waitUntil(
      async () => (await currentVolume()) < target.volume * 0.82,
      1_250,
      "speech after silence did not reduce volume",
    );
    await toggle();
    const restoreMs = await waitUntil(
      restored,
      800,
      "turning off did not promptly restore original volume",
    );
    assert.deepEqual(faults, []);
    console.log(
      JSON.stringify({
        productionReactPreloadMainNative: true,
        briefSpeechIgnored: true,
        attackMs: Math.round(attackMs),
        restoreMs: Math.round(restoreMs),
        restoredAfterSilence: true,
        writes,
        onlyOwnSyntheticSession: true,
      }),
    );
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (service) await service.dispose();
    await probe.close();
    await view.webContents
      .executeJavaScript("window.syntheticOsc?.stop();window.syntheticContext?.close()")
      .catch(() => {});
    view.destroy();
    clearTimeout(deadline);
    app.exit(process.exitCode || 0);
  }
});
