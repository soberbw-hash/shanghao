import { rename } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

export async function replacePersistedSnapshot(
  temporary: string,
  destination: string,
): Promise<void> {
  // A Windows reader can hold the previous snapshot open briefly during replacement.
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(temporary, destination);
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (
        process.platform !== "win32" ||
        attempt >= 8 ||
        (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY")
      )
        throw error;
      await delay(Math.min(240, 30 * 2 ** attempt));
    }
  }
}
