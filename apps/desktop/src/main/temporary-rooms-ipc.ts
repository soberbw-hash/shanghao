import { app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import {
  IPC_CHANNELS,
  type TemporaryRoomManageRequest,
  type TemporaryProfileSelection,
} from "@private-voice/shared";
import { TemporaryIdentityStore } from "./temporary-identity-store";
import { temporaryAvatarPresetId } from "../../../../packages/shared/src/constants/temporary-avatar-portraits";
import { TemporaryRoomClient } from "./temporary-room-client";
import type { SignalingClientBridge } from "./signaling-client";
import { TemporaryLanDiscovery } from "./temporary-lan-discovery";
import { TemporaryLanHost } from "./temporary-lan-host";
import { createTemporaryRoomRouter } from "./temporary-room-router";

export function registerTemporaryRoomsIpc(options: {
  getMainWindow: () => BrowserWindow | null | undefined;
  endpoint: () => string;
  signaling: SignalingClientBridge;
}): TemporaryRoomClient {
  const identity = new TemporaryIdentityStore(app.getPath("userData"));
  const discovery = new TemporaryLanDiscovery();
  const host = new TemporaryLanHost({ identity, discovery });
  const client = new TemporaryRoomClient(
    identity,
    options.endpoint,
    undefined,
    createTemporaryRoomRouter({ identity, discovery, host, endpoint: options.endpoint }),
  );
  const requireOwner = (event: IpcMainInvokeEvent) => {
    const owner = options.getMainWindow()?.webContents;
    if (!owner || event.sender !== owner || event.senderFrame !== owner.mainFrame)
      throw Error("temporary_sender_invalid");
  };
  options.signaling.setTemporaryConnectionProvider((url) => client.acquire(url));
  client.onState((state) => {
    const window = options.getMainWindow();
    if (window && !window.isDestroyed())
      window.webContents.send(IPC_CHANNELS.temporaryRooms.changed, state);
  });
  ipcMain.handle(IPC_CHANNELS.temporaryRooms.getProfile, async (event) => {
    requireOwner(event);
    const profile = await identity.getProfile();
    if (!profile) return undefined;
    return {
      nickname: profile.nickname,
      avatarId: profile.avatarId,
      accountAvatarPresetId: temporaryAvatarPresetId(profile.avatarDataUrl),
    } satisfies TemporaryProfileSelection;
  });
  ipcMain.handle(
    IPC_CHANNELS.temporaryRooms.saveProfile,
    (event, profile: TemporaryProfileSelection) => {
      requireOwner(event);
      return identity.saveProfile(profile);
    },
  );
  ipcMain.handle(IPC_CHANNELS.temporaryRooms.create, (event, mode?: "direct" | "server") => {
    requireOwner(event);
    return client.create(mode);
  });
  ipcMain.handle(
    IPC_CHANNELS.temporaryRooms.join,
    (event, code: string, mode?: "direct" | "server") => {
      requireOwner(event);
      return client.join(code, mode);
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.temporaryRooms.manage,
    (event, request: TemporaryRoomManageRequest) => {
      requireOwner(event);
      return client.manage(request);
    },
  );
  ipcMain.handle(IPC_CHANNELS.temporaryRooms.release, (event, id: string) => {
    requireOwner(event);
    client.release(id);
  });
  app.once("before-quit", () => {
    client.close();
    void host.close().finally(() => discovery.stop());
  });
  return client;
}
