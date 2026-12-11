export interface LocalChronicleEntry {
  id: string;
  at: number;
  text: string;
  reaction?: "funny" | "flat";
}

export const MAX_DAILY_CHRONICLE_ENTRIES = 1024;
export const ROOM_CHRONICLE_RETENTION_DAYS = 30;
export const ROOM_CHRONICLE_PAGE_SIZE = 32;
export const ROOM_CHRONICLE_SOLO_GRACE_MS = 5 * 60_000;

const chronicleDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const CHRONICLE_DAY_START_MS = (4 * 60 + 30) * 60_000;
const DAY_MS = 86_400_000;

export const getShanghaiCalendarDate = (at = Date.now()): string => chronicleDateFormat.format(at);

export const getRoomChronicleDate = (at = Date.now()): string =>
  getShanghaiCalendarDate(at - CHRONICLE_DAY_START_MS);

export const getRoomChronicleDayStart = (date: string): number =>
  Date.parse(`${date}T04:30:00+08:00`);

export const getNextRoomChronicleDayStart = (at = Date.now()): number =>
  getRoomChronicleDayStart(getRoomChronicleDate(at)) + DAY_MS;

/** Accept calendar-day archives from earlier relays during the release transition. */
export const matchesRoomChronicleEntryDate = (at: number, date: string): boolean =>
  getRoomChronicleDate(at) === date || getShanghaiCalendarDate(at) === date;

export interface RoomChronicleDay {
  gameMatches?: import("./room.types").DailyRoomGameMatch[];
  date: string;
  entries: LocalChronicleEntry[];
}

export interface RoomChronicleDateSummary {
  date: string;
  count: number;
}

export interface RoomAlmanacAdvice {
  good: string;
  avoid: string;
  game?: string;
  sourceDate?: string;
}

export interface ChronicleExportDestination {
  folder: "documents" | "downloads" | "desktop";
  fileName: string;
}

export interface ChronicleArchiveApi {
  export(
    roomId: string,
    destination: ChronicleExportDestination,
    day?: RoomChronicleDay,
  ): Promise<{ saved: true; filePath: string }>;
  read(roomId: string): Promise<LocalChronicleEntry[]>;
  append(roomId: string, entries: LocalChronicleEntry[]): Promise<LocalChronicleEntry[]>;
  react(
    roomId: string,
    id: string,
    reaction?: LocalChronicleEntry["reaction"],
  ): Promise<LocalChronicleEntry[]>;
}
