import { app, ipcMain } from "electron";
import { realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  matchesRoomChronicleEntryDate,
  IPC_CHANNELS,
  isStoredRoomId,
  MAX_DAILY_CHRONICLE_ENTRIES,
  type ChronicleExportDestination,
  type RoomChronicleDay,
} from "@private-voice/shared";
import type { AccountDesktopService } from "./account-service";
import type { SettingsStore } from "./settings-store";
import { ChronicleArchiveStore, isLocalChronicleEntry } from "./chronicle-archive-store";

export function registerChronicleArchiveIpc(
  accounts: AccountDesktopService,
  settings: SettingsStore,
) {
  const currentScope = () => {
    const account = accounts.getSnapshot();
    if (account.status !== "signed_in" || !account.profile) throw Error("account_session_expired");
    return JSON.stringify([account.profile.userId, settings.getSnapshot().relayServerUrl]);
  };
  const store = new ChronicleArchiveStore(
    path.join(app.getPath("userData"), "room-chronicles"),
    currentScope,
  );
  ipcMain.handle(
    IPC_CHANNELS.chronicleArchive.export,
    async (_event, roomId, destination: ChronicleExportDestination, day?: RoomChronicleDay) => {
      const scope = currentScope();
      const folder = destination?.folder;
      const name = destination?.fileName;
      if (
        !isStoredRoomId(roomId) ||
        (folder !== "documents" && folder !== "downloads" && folder !== "desktop") ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 100 ||
        /[<>:"/\\|?*]/.test(name) ||
        Array.from(name).some((char) => char.charCodeAt(0) < 32) ||
        /^[.]|[. ]$|^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)
      )
        throw Error("chronicle_export_destination_invalid");
      const fileName = /\.json$/i.test(name) ? name : name + ".json";
      if (
        day !== undefined &&
        (!day ||
          !isStoredRoomId(roomId) ||
          typeof day.date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
          !Array.isArray(day.entries) ||
          day.entries.length > MAX_DAILY_CHRONICLE_ENTRIES ||
          !day.entries.every(
            (entry) =>
              isLocalChronicleEntry(entry) &&
              entry.at <= 8.64e15 &&
              matchesRoomChronicleEntryDate(entry.at, day.date),
          ))
      )
        throw Error("chronicle_archive_invalid");
      const entries =
        day?.entries.map(({ id, at, text }) => ({ id, at, text })) ?? (await store.read(roomId));
      const filePath = path.join(await realpath(app.getPath(folder)), fileName);
      if (currentScope() !== scope) throw Error("chronicle_archive_scope_changed");
      // New files only: an export must never replace recordings or a previous dataset.
      await writeFile(
        filePath,
        JSON.stringify(
          { format: "shanghao-chronicle", version: 1, roomId, generatedStories: true, entries },
          null,
          2,
        ),
        { flag: "wx", mode: 0o600 },
      );
      return { saved: true, filePath };
    },
  );
  ipcMain.handle(IPC_CHANNELS.chronicleArchive.read, (_event, roomId) => store.read(roomId));
  ipcMain.handle(IPC_CHANNELS.chronicleArchive.append, (_event, roomId, entries) =>
    store.append(roomId, entries),
  );
  ipcMain.handle(IPC_CHANNELS.chronicleArchive.react, (_event, roomId, id, reaction) =>
    store.react(roomId, id, reaction),
  );
}
