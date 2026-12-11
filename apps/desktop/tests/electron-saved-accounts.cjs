/* global require, __dirname, process, console, document, KeyboardEvent, requestAnimationFrame, URL, Response, Buffer */
/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { app, BrowserWindow, ipcMain, safeStorage } = require("electron");
const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
require("tsx/cjs");
const { AccountDesktopService } = require("../src/main/account-service.ts");
const { AccountSessionStore } = require("../src/main/account-session-store.ts");
const directory = require("./electron-isolated-profile.cjs").configureIsolatedProfile(
  app,
  "saved-accounts",
);
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  let view;
  try {
    const profiles = [
      { userId: "alpha", username: "firstaccount", displayName: "橘子汽水" },
      { userId: "beta", username: "secondaccount", displayName: "青提冰茶" },
    ];
    const vault = path.join(directory, "account-login.bin");
    await writeFile(
      vault,
      await safeStorage.encryptStringAsync(
        JSON.stringify({
          identifier: profiles[0].username,
          password: "SyntheticFirst123",
          profile: profiles[0],
        }),
      ),
    );
    const store = new AccountSessionStore(directory);
    const scope = "cloudbase:isolated-fixture";
    const signIns = [];
    let active;
    const createService = () => {
      const account = new AccountDesktopService(
        store,
        () => "wss://example.test",
        async (url) => {
          if (new URL(url).pathname === "/api/account/status")
            return Response.json({ configured: true, auth: { provider: "cloudbase" } });
          return Response.json({ profile: active });
        },
      );
      Object.assign(account, {
        accountProvider: "cloudbase",
        cloudbaseEnvId: "isolated-fixture",
        localCloudbaseConfig: { envId: "isolated-fixture" },
        cloudbase: {
          login: async (identifier, password) => {
            signIns.push({ identifier, password });
            active = profiles.find(
              (profile) => profile.username === identifier || profile.userId === identifier,
            );
            assert.ok(active);
            return {
              profile: active,
              session: {
                provider: "cloudbase",
                tokenType: "Bearer",
                accessToken: "synthetic-token",
                refreshToken: "synthetic-refresh",
                expiresAt: Date.now() / 1000 + 3600,
              },
            };
          },
          signOut: async () => {
            active = undefined;
          },
        },
      });
      return account;
    };
    let account = createService();
    assert.equal((await account.initialize()).status, "signed_out");
    assert.deepEqual(
      (await account.listSavedAccounts()).map((entry) => entry.id),
      ["legacy"],
    );
    await account.login({ identifier: "secondaccount", password: "SyntheticSecond123" });
    await account.logout();
    assert.equal(await store.read(), undefined);
    account = createService();
    assert.equal((await account.initialize()).status, "signed_out");
    assert.equal(signIns.length, 1);
    const saved = await account.listSavedAccounts();
    assert.deepEqual(
      saved.map((entry) => entry.profile.userId),
      ["beta", "alpha"],
    );
    assert.ok(saved.every((entry) => !Object.hasOwn(entry, "password")));
    assert.equal((await readFile(vault)).includes("SyntheticSecond123"), false);
    const selectFirst = () => account.loginSavedAccount(saved[1].id, true);
    assert.equal((await selectFirst()).profile.userId, "alpha");
    await account.logout();
    // Typing an alias updates the saved identity rather than adding a duplicate row.
    await account.login({ identifier: "alpha", password: "SyntheticFirst456" });
    await account.logout();
    assert.equal((await account.listSavedAccounts()).length, 2);
    assert.equal((await store.readRememberedLogin("alpha", scope)).password, "SyntheticFirst456");
    await account.loginSavedAccount(saved[1].id, false);
    await account.logout();
    assert.deepEqual(
      (await account.listSavedAccounts()).map((entry) => entry.profile.userId),
      ["beta"],
    );
    await Promise.all([
      store.writeRememberedLogin(
        { identifier: "firstaccount", password: "SyntheticFirst456", profile: profiles[0] },
        scope,
      ),
      store.writeRememberedLogin(
        { identifier: "other", password: "SyntheticOther123" },
        "cloudbase:another",
      ),
    ]);
    assert.equal((await store.readRememberedLogins()).length, 3);
    assert.equal((await account.listSavedAccounts()).length, 2);

    const preload = path.join(directory, "saved-accounts-preload.cjs");
    const handlers = {
      listSavedAccounts: () => account.listSavedAccounts(),
      forgetSavedAccount: (id) => account.forgetSavedAccount(id),
      loginSavedAccount: async (id, rememberMe) => {
        await account.loginSavedAccount(id, rememberMe);
        return account.logout();
      },
    };
    for (const [name, handler] of Object.entries(handlers))
      ipcMain.handle(`test-saved:${name}`, (_event, ...args) => handler(...args));
    await writeFile(
      preload,
      `const { contextBridge, ipcRenderer } = require('electron');
      contextBridge.exposeInMainWorld('desktopApi', { overlay: { onQuickMessageMute: () => () => {} }, account: Object.fromEntries(
        ${JSON.stringify(Object.keys(handlers))}.map(name => [name, (...args) => ipcRenderer.invoke('test-saved:' + name, ...args)])
      ) });`,
    );
    const { build, loadConfigFromFile } = await import("vite");
    const fixtures = path.join(__dirname, "fixtures");
    const { config } = await loadConfigFromFile(
      { command: "build", mode: "production" },
      path.join(__dirname, "../vite.config.mts"),
    );
    const outDir = path.join(directory, "preview");
    await build({
      ...config,
      configFile: false,
      root: fixtures,
      logLevel: "error",
      build: {
        outDir,
        assetsInlineLimit: 0,
        rollupOptions: { input: path.join(fixtures, "saved-accounts.html") },
      },
    });
    view = new BrowserWindow({
      width: 920,
      height: 680,
      show: false,
      webPreferences: { preload, offscreen: true, backgroundThrottling: false },
    });
    view.webContents.on("console-message", (event) => {
      if (event.level === "error") console.error(event.message);
    });
    await view.loadFile(path.join(outDir, "saved-accounts.html"));
    const run = (task) => view.webContents.executeJavaScript(`(${task.toString()})()`);
    await run(async () => {
      const picker = () => document.querySelector(".account-login-summary");
      for (let i = 0; i < 180 && !picker(); i++) await new Promise(requestAnimationFrame);
      const summary = picker()?.querySelector("summary");
      if (!summary?.textContent.includes("橘子汽水"))
        throw Error("Latest account did not fill the picker");
      const card = document.querySelector(".account-card");
      await Promise.allSettled(card.getAnimations().map((animation) => animation.finished));
      summary.click();
      await new Promise(requestAnimationFrame);
      const options = [...picker().querySelectorAll(".account-saved-option")];
      const menu = picker().querySelector(".account-saved-menu").getBoundingClientRect();
      const password = document.querySelector('input[autocomplete="current-password"]');
      if (!picker().open || options.length !== 2 || menu.bottom <= menu.top || password.value)
        throw Error("Picker must show both accounts without filling a plaintext password");
    });
    if (process.env.SHANGHAO_SAVED_ACCOUNTS_CAPTURE)
      await writeFile(
        process.env.SHANGHAO_SAVED_ACCOUNTS_CAPTURE,
        (await view.webContents.capturePage()).toPNG(),
      );
    const count = signIns.length;
    await run(async () => {
      const picker = document.querySelector(".account-login-summary");
      const option = [...picker.querySelectorAll(".account-saved-option")].find((row) =>
        row.textContent.includes("青提冰茶"),
      );
      option.click();
      if (picker.open) throw Error("Choosing an account should close the picker");
      await new Promise(requestAnimationFrame);
      document.querySelector(".account-form").requestSubmit();
    });
    for (let i = 0; i < 100 && signIns.length === count; i++)
      await require("node:timers/promises").setTimeout(20);
    assert.equal(signIns.at(-1).identifier, "secondaccount");
    assert.equal(signIns.at(-1).password, "SyntheticSecond123");
    await run(async () => {
      const picker = document.querySelector(".account-login-summary");
      const trigger = picker.querySelector("summary");
      const forget = picker.querySelector('[aria-label="移除本机记录 橘子汽水"]');
      for (let i = 0; i < 120 && forget.disabled; i++) await new Promise(requestAnimationFrame);
      trigger.click();
      forget.click();
      for (let i = 0; i < 120 && picker.querySelectorAll(".account-saved-option").length !== 1; i++)
        await new Promise(requestAnimationFrame);
      if (picker.querySelectorAll(".account-saved-option").length !== 1)
        throw Error("The removed account is still listed");
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      if (picker.open) throw Error("Escape did not close the picker");
      trigger.click();
      picker.querySelector(".account-saved-new").click();
      await new Promise(requestAnimationFrame);
      if (document.querySelector('input[autocomplete="username"]').value)
        throw Error("Manual login did not clear the selection");
    });
    const damaged = Buffer.from("invalid synthetic encrypted data");
    await writeFile(vault, damaged);
    await assert.rejects(
      store.writeRememberedLogin({ identifier: "third", password: "SyntheticThird123" }, scope),
      /account_secure_storage_unavailable/,
    );
    assert.deepEqual(await readFile(vault), damaged);
    console.log(
      "Saved accounts: secure migration, restart, logout, account selection, opt-out and removal verified",
    );
    view.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    view?.destroy();
    app.exit(1);
  }
});
