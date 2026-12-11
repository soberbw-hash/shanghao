/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, console */
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "toolbox-ipc");
require("tsx/cjs");
const { registerToolboxIpc } = require("../src/main/toolbox-ipc.ts");

app.whenReady().then(async () => {
  let owner;
  let other;
  try {
    ipcMain.handle("app:write-log", () => undefined);
    registerToolboxIpc(() => owner, undefined, false);
    const createView = async () => {
      const view = new BrowserWindow({
        show: false,
        webPreferences: {
          preload: path.join(__dirname, "../dist-electron/preload/index.cjs"),
          contextIsolation: true,
          sandbox: true,
        },
      });
      await view.loadURL("data:text/html,ShangHao");
      return view;
    };
    owner = await createView();
    const expression = 'window.desktopApi.toolbox.status("com.shanghao.riftkit")';
    const status = await owner.webContents.executeJavaScript(expression);
    if (!["unsupported", "not-installed", "installed", "connected"].includes(status.availability))
      throw Error("real preload did not receive a Toolbox status from Main");
    other = await createView();
    const denied = await other.webContents.executeJavaScript(
      `${expression}.then(() => false, error => String(error).includes("toolbox_invalid_request"))`,
    );
    if (!denied) throw Error("Toolbox accepted a request from a different window");
    console.log("Real Toolbox preload and Main IPC work; foreign windows are denied.");
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
