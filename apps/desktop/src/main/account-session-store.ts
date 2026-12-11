import { readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

import { safeStorage } from "electron";

import {
  isAccountAvatarPresetId,
  type AccountRememberedLogin,
  type AccountProfile,
} from "@private-voice/shared";

import { writePrivateFileAtomically } from "./atomic-private-file";

export interface PersistedAccountSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  tokenType: string;
  /** Identifies the auth provider so a migration never restores a stale token. */
  provider?: "cloudbase" | "supabase";
  userId?: string;
}

interface SavedLogin extends AccountRememberedLogin {
  id: string;
  scope?: string;
}

const isPersistedSession = (value: unknown): value is PersistedAccountSession => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PersistedAccountSession>;
  return (
    typeof candidate.accessToken === "string" &&
    candidate.accessToken.length > 0 &&
    candidate.accessToken.length <= 8_192 &&
    typeof candidate.refreshToken === "string" &&
    candidate.refreshToken.length > 0 &&
    candidate.refreshToken.length <= 4_096 &&
    typeof candidate.expiresAt === "number" &&
    Number.isFinite(candidate.expiresAt) &&
    typeof candidate.tokenType === "string" &&
    candidate.tokenType.length <= 32 &&
    (candidate.userId === undefined ||
      (typeof candidate.userId === "string" && candidate.userId.length <= 128))
  );
};

const isRememberedLogin = (value: unknown): value is AccountRememberedLogin => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AccountRememberedLogin>;
  return (
    typeof candidate.identifier === "string" &&
    candidate.identifier.length > 0 &&
    candidate.identifier.length <= 254 &&
    typeof candidate.password === "string" &&
    candidate.password.length > 0 &&
    candidate.password.length <= 128
  );
};
const rememberedProfile = (value: unknown): AccountProfile | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const profile = value as AccountProfile;
  if (
    typeof profile.userId !== "string" ||
    !profile.userId ||
    profile.userId.length > 128 ||
    typeof profile.username !== "string" ||
    !profile.username ||
    profile.username.length > 254 ||
    typeof profile.displayName !== "string" ||
    !profile.displayName ||
    profile.displayName.length > 128
  )
    return undefined;
  return {
    userId: profile.userId,
    username: profile.username,
    displayName: profile.displayName,
    accountAvatarPresetId: isAccountAvatarPresetId(profile.accountAvatarPresetId)
      ? profile.accountAvatarPresetId
      : undefined,
    avatarUrl:
      typeof profile.avatarUrl === "string" && profile.avatarUrl.length <= 1_048_576
        ? profile.avatarUrl
        : undefined,
  };
};

/** Keeps account credentials outside settings.json and encrypts them with the OS key store. */
export class AccountSessionStore {
  private readonly filePath: string;
  private readonly rememberedLoginFilePath: string;
  private sessionWrites: Promise<void> = Promise.resolve();
  private loginWrites: Promise<void> = Promise.resolve();

  constructor(userDataDirectory: string) {
    this.filePath = path.join(userDataDirectory, "account-session.bin");
    this.rememberedLoginFilePath = path.join(userDataDirectory, "account-login.bin");
  }

  read(): Promise<PersistedAccountSession | undefined> {
    return this.withSessionFile(() => this.readSessionFile());
  }

  private async readSessionFile(): Promise<PersistedAccountSession | undefined> {
    let encrypted: Buffer;
    try {
      encrypted = await readFile(this.filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }

    try {
      const decrypted = await safeStorage.decryptStringAsync(encrypted);
      const parsed = JSON.parse(decrypted.result) as unknown;
      if (!isPersistedSession(parsed)) throw new Error("invalid_account_session_shape");
      if (decrypted.shouldReEncrypt) await this.writeSessionFile(parsed);
      return parsed;
    } catch {
      // A transient OS key-store failure must not erase recoverable encrypted bytes.
      return undefined;
    }
  }

  write(session: PersistedAccountSession): Promise<void> {
    return this.withSessionFile(() => this.writeSessionFile(session));
  }

  private async writeSessionFile(session: PersistedAccountSession): Promise<void> {
    if (!isPersistedSession(session)) throw new Error("invalid_account_session_shape");
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error("account_secure_storage_unavailable");
    }
    const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(session));
    await writePrivateFileAtomically(this.filePath, encrypted);
  }

  clear(): Promise<void> {
    return this.withSessionFile(() => rm(this.filePath, { force: true }));
  }

  private withSessionFile<T>(operation: () => Promise<T>): Promise<T> {
    const task = this.sessionWrites.then(operation);
    this.sessionWrites = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }

  async readRememberedLogins(): Promise<SavedLogin[]> {
    await this.loginWrites;
    const { logins, shouldReEncrypt } = await this.readLoginFile();
    if (shouldReEncrypt) await this.updateLoginFile((current) => current).catch(() => undefined);
    return logins;
  }

  async readRememberedLogin(userId?: string, scope?: string): Promise<SavedLogin | undefined> {
    return (await this.readRememberedLogins()).find(
      (login) =>
        (!userId || login.profile?.userId === userId) && (!login.scope || login.scope === scope),
    );
  }

  async writeRememberedLogin(login: AccountRememberedLogin, scope?: string): Promise<void> {
    if (!isRememberedLogin(login)) throw new Error("invalid_account_login_shape");
    await this.updateLoginFile((logins) => {
      const existing = logins.find((item) => this.matchesLogin(item, login, scope));
      return [
        { ...login, id: existing?.id ?? randomUUID(), scope },
        ...logins.filter((item) => !this.matchesLogin(item, login, scope)),
      ];
    });
  }

  async removeRememberedLogin(id: string, scope?: string): Promise<void> {
    await this.updateLoginFile((logins) =>
      logins.filter((login) => login.id !== id || (login.scope && login.scope !== scope)),
    );
  }

  async removeRememberedAccount(login: AccountRememberedLogin, scope?: string): Promise<void> {
    await this.updateLoginFile((logins) =>
      logins.filter((item) => !this.matchesLogin(item, login, scope)),
    );
  }

  async updateRememberedProfile(profile: AccountProfile, scope?: string): Promise<void> {
    await this.updateLoginFile((logins) =>
      logins.map((login) =>
        login.profile?.userId === profile.userId && (!login.scope || login.scope === scope)
          ? { ...login, profile }
          : login,
      ),
    );
  }

  private matchesLogin(item: SavedLogin, login: AccountRememberedLogin, scope?: string): boolean {
    if (item.scope && item.scope !== scope) return false;
    if (item.profile && login.profile) return item.profile.userId === login.profile.userId;
    return item.identifier === login.identifier;
  }

  private async readLoginFile(): Promise<{ logins: SavedLogin[]; shouldReEncrypt: boolean }> {
    let encrypted: Buffer;
    try {
      encrypted = await readFile(this.rememberedLoginFilePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { logins: [], shouldReEncrypt: false };
      throw error;
    }
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(encrypted);
      const parsed = JSON.parse(result) as { version?: unknown; logins?: unknown };
      // Read the single-account format without changing it until the first successful write.
      if (parsed?.version === undefined && isRememberedLogin(parsed)) {
        return {
          logins: [{ ...parsed, id: "legacy", profile: rememberedProfile(parsed.profile) }],
          shouldReEncrypt,
        };
      }
      if (parsed?.version !== 2 || !Array.isArray(parsed.logins))
        throw new Error("invalid_account_login_shape");
      const logins = parsed.logins.map((login: SavedLogin) => {
        if (
          !isRememberedLogin(login) ||
          typeof login.id !== "string" ||
          !login.id ||
          (login.scope !== undefined && typeof login.scope !== "string")
        )
          throw new Error("invalid_account_login_shape");
        return { ...login, profile: rememberedProfile(login.profile) };
      });
      return { logins, shouldReEncrypt };
    } catch (error) {
      throw new Error("account_secure_storage_unavailable", { cause: error });
    }
  }

  private updateLoginFile(update: (logins: SavedLogin[]) => SavedLogin[]): Promise<void> {
    const task = this.loginWrites.then(async () => {
      const { logins: before, shouldReEncrypt } = await this.readLoginFile();
      const logins = update(before);
      if (
        !shouldReEncrypt &&
        before.length === logins.length &&
        before.every((login, index) => login === logins[index])
      )
        return;
      if (!(await safeStorage.isAsyncEncryptionAvailable()))
        throw new Error("account_secure_storage_unavailable");
      const encrypted = await safeStorage.encryptStringAsync(
        JSON.stringify({
          version: 2,
          logins: logins.map((login) => ({ ...login, profile: rememberedProfile(login.profile) })),
        }),
      );
      await writePrivateFileAtomically(this.rememberedLoginFilePath, encrypted);
    });
    this.loginWrites = task.catch(() => undefined);
    return task;
  }
}
