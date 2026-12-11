import { app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import {
  IPC_CHANNELS,
  RIFTKIT_ID,
  type AccountSnapshot,
  type GameDetectionSnapshot,
} from "@private-voice/shared";
import { RiftKitToolbox } from "./riftkit-toolbox";
import { RiftKitSession } from "./riftkit-session";

export function registerToolboxIpc(
  getMainWindow: () => BrowserWindow | null | undefined,
  deferBackgroundDownload?: () => boolean,
  startBackground = true,
) {
  const riftKit = new RiftKitToolbox(app.getVersion(), deferBackgroundDownload);
  const runtime = new RiftKitSession((stillWanted) =>
    riftKit.launchForLeague(stillWanted, () => {
      if (stillWanted()) runtime.installed();
    }),
  );
  if (startBackground) {
    // Update installed tools independently of the game auto-launch setting.
    const stopBackground = riftKit.start();
    let shuttingDown = false;
    let finished = false;
    app.on("before-quit", (event) => {
      stopBackground();
      if (finished || !runtime.hasWork) return;
      event.preventDefault();
      if (shuttingDown) return;
      shuttingDown = true;
      void runtime.stop().finally(() => {
        finished = true;
        app.quit();
      });
    });
  }
  const authorize = (event: IpcMainInvokeEvent, id: unknown) => {
    const owner = getMainWindow()?.webContents;
    const frame = event.senderFrame;
    if (
      !owner ||
      event.sender.id !== owner.id ||
      !frame ||
      frame.processId !== owner.mainFrame.processId ||
      frame.routingId !== owner.mainFrame.routingId ||
      id !== RIFTKIT_ID
    )
      throw new Error("toolbox_invalid_request");
  };
  ipcMain.handle(IPC_CHANNELS.toolbox.status, (event, id: unknown) => {
    authorize(event, id);
    return riftKit.status();
  });
  ipcMain.handle(IPC_CHANNELS.toolbox.install, async (event, id: unknown) => {
    authorize(event, id);
    const status = await riftKit.install();
    if (status.availability === "installed" || status.availability === "connected")
      runtime.installed();
    return status;
  });
  ipcMain.handle(IPC_CHANNELS.toolbox.open, (event, id: unknown, theme: unknown) => {
    authorize(event, id);
    if (theme !== "light" && theme !== "dark" && theme !== "system")
      throw new Error("toolbox_invalid_theme");
    return runtime.open((scope) => riftKit.open(theme, scope));
  });
  ipcMain.handle(IPC_CHANNELS.toolbox.update, (event, id: unknown) => {
    authorize(event, id);
    return riftKit.update();
  });
  ipcMain.handle(IPC_CHANNELS.toolbox.uninstall, (event, id: unknown) => {
    authorize(event, id);
    return riftKit.uninstall();
  });
  return {
    sync: (account: AccountSnapshot, game: GameDetectionSnapshot, autoLaunchEnabled: boolean) =>
      runtime.sync(
        account.status === "signed_in" ? account.profile?.userId : undefined,
        autoLaunchEnabled,
        game.gameName === "英雄联盟",
      ),
  };
}
