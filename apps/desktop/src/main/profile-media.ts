import { rm } from "node:fs/promises";
import path from "node:path";
import { app } from "electron";

export const clearAvatarImage = async (avatarPath?: string): Promise<void> => {
  if (!avatarPath) return;
  const directory = path.join(app.getPath("userData"), "avatars");
  const relative = path.relative(directory, path.resolve(avatarPath));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return;
  await rm(avatarPath, { force: true });
};
