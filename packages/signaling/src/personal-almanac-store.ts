import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  getShanghaiCalendarDate,
  parsePersonalAlmanacProfile,
  type PersonalAlmanacProfile,
  type PersonalAlmanacSign,
  type PersonalAlmanacState,
} from "@private-voice/shared";
import { AccountServerError } from "./account-service";

interface SavedAlmanac {
  version: 1;
  profile: PersonalAlmanacProfile;
  sign?: PersonalAlmanacSign;
}

export class PersonalAlmanacStore {
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(private readonly directory: string) {}

  private async load(path: string, year: number): Promise<SavedAlmanac | undefined> {
    let json: string;
    try {
      json = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
    const record = JSON.parse(json) as SavedAlmanac;
    if (record?.version !== 1) throw Error("invalid_personal_almanac_record");
    record.profile = parsePersonalAlmanacProfile(record.profile, year);
    if (
      record.sign &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(record.sign.date) ||
        !Number.isInteger(record.sign.luckyNumber) ||
        record.sign.luckyNumber < 1 ||
        record.sign.luckyNumber > 9 ||
        typeof record.sign.line !== "string" ||
        record.sign.line.length > 160)
    )
      throw Error("invalid_personal_almanac_record");
    return record;
  }

  private async save(path: string, record: SavedAlmanac) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(record), { flag: "wx", mode: 0o600 });
      await rename(temporary, path);
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  }

  access(
    userId: string,
    action:
      | { kind: "read" }
      | { kind: "clear" }
      | { kind: "save"; profile: unknown }
      | {
          kind: "draw";
          line: (date: string, profile: PersonalAlmanacProfile, roll: number) => Promise<string>;
        },
    now = Date.now(),
  ): Promise<PersonalAlmanacState> {
    const key = createHash("sha256").update(userId).digest("hex");
    const path = join(this.directory, `${key}.json`);
    const date = getShanghaiCalendarDate(now);
    const year = Number(date.slice(0, 4));
    const task = (this.pending.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        let record = await this.load(path, year);
        if (action.kind === "save") {
          let profile: PersonalAlmanacProfile;
          try {
            profile = parsePersonalAlmanacProfile(action.profile, year);
          } catch (error) {
            throw new AccountServerError("account_invalid_request", { cause: error });
          }
          record = { version: 1, profile, sign: record?.sign };
          await this.save(path, record);
        } else if (action.kind === "clear") {
          record = { version: 1, profile: {} };
          await this.save(path, record);
        } else if (action.kind === "draw" && record?.sign?.date !== date) {
          const hash = createHash("sha256")
            .update(key + date)
            .digest();
          const profile = record?.profile ?? {};
          const roll = hash.readUInt32BE(4);
          const line = await action.line(date, profile, roll);
          const sign = {
            date,
            luckyNumber: 1 + (hash.readUInt32BE(0) % 9),
            line: line === record?.sign?.line ? await action.line(date, profile, roll + 1) : line,
          };
          record = { version: 1, profile, sign };
          await this.save(path, record);
        }
        return {
          needsIntro: !record,
          profile: record?.profile ?? {},
          sign: record?.sign?.date === date ? record.sign : undefined,
        };
      });
    this.pending.set(key, task);
    const release = () => {
      if (this.pending.get(key) === task) this.pending.delete(key);
    };
    void task.then(release, release);
    return task;
  }
}
