import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** Playback changes only an app-owned marker, never the source recording's dates. */
export function createRecordingPlaybackActivity(directory: string) {
  const filename = (id: string) =>
    path.join(directory, createHash("sha256").update(id).digest("hex"));
  const pending = new Map<string, Promise<void>>();
  return {
    mark(id: string) {
      if (pending.has(id)) return pending.get(id)!;
      const target = filename(id);
      const temporary = `${target}.${randomUUID()}.tmp`;
      const writing = (async () => {
        await mkdir(directory, { recursive: true });
        if ((await lstat(directory)).isSymbolicLink())
          throw Error("redirected_recording_usage_directory");
        await writeFile(temporary, "", { flag: "wx" });
        await rename(temporary, target);
      })().finally(async () => {
        await rm(temporary, { force: true }).catch(() => undefined);
        pending.delete(id);
      });
      pending.set(id, writing);
      return writing;
    },
    async lastPlayed(id: string): Promise<number> {
      if (pending.has(id)) return Infinity;
      try {
        const info = await lstat(filename(id));
        return info.isFile() && !info.isSymbolicLink() ? info.mtimeMs : Infinity;
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? 0 : Infinity;
      }
    },
  };
}
