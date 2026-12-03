import { createHash, randomUUID } from "node:crypto";
import {
  cp,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inspectStorageDirectory } from "./storage-usage";

interface InstallState {
  sourceRevision: string;
  installedAt: number;
  lastUsedAt?: number;
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const stateFile = "install-state.json";
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
};

async function directoryExists(anchor: string, directory: string) {
  try {
    const info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error("asset_studio_invalid_directory");
    // Windows may spell the trusted profile base with an alias or a short path.
    const relative = path.relative(anchor, directory);
    const expected = path.join(await realpath(anchor), relative);
    if (path.relative(expected, await realpath(directory))) {
      throw Error("asset_studio_redirected_directory");
    }
    return true;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

export function createAssetStudioStorage(
  root: string,
  source: string,
  now = Date.now,
  sharedAssetsDirectory = path.resolve(source, "../app.asar/dist/assets"),
) {
  const anchor = path.dirname(path.dirname(path.resolve(root)));
  const ownedDirectoryExists = (directory: string) => directoryExists(anchor, directory);
  const installed = path.join(root, "installed");
  const replaced = path.join(root, "previous");
  const discarded = path.join(root, "discarded");
  const leases = path.join(root, "leases");
  const readState = async (): Promise<InstallState | undefined> => {
    if (!(await ownedDirectoryExists(installed))) return;
    const file = path.join(installed, stateFile);
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 2048)
      throw Error("asset_studio_invalid_state");
    const state = JSON.parse(await readFile(file, "utf8")) as InstallState;
    if (
      !state ||
      !/^[a-f0-9]{64}$/u.test(state.sourceRevision) ||
      !Number.isSafeInteger(state.installedAt) ||
      state.installedAt < 0 ||
      (state.lastUsedAt !== undefined &&
        (!Number.isSafeInteger(state.lastUsedAt) || state.lastUsedAt < state.installedAt))
    )
      throw Error("asset_studio_invalid_state");
    return state;
  };
  const readManifest = () => readFile(path.join(source, "manifest.json"));
  const activeLeases = async () => {
    if (!(await ownedDirectoryExists(leases))) return [];
    return (await readdir(leases)).filter((entry) => {
      const pid = /^(\d{1,10})-[a-f0-9-]{36}$/u.exec(entry)?.[1];
      return pid && Number(pid) > 0 && alive(Number(pid));
    });
  };
  const lock = async () => {
    await mkdir(leases, { recursive: true });
    await ownedDirectoryExists(leases);
    const name = `${process.pid}-${randomUUID()}`;
    const file = path.join(leases, name);
    const release = async () => {
      await unlink(file).catch(() => undefined);
    };
    await writeFile(file, "", { flag: "wx" });
    try {
      // Each process publishes its lease before checking for another owner.
      if ((await activeLeases()).some((entry) => entry !== name)) throw Error("asset_studio_busy");
      return release;
    } catch (error) {
      await release();
      throw error;
    }
  };
  const writeState = async (directory: string, state: InstallState) => {
    const temporary = path.join(directory, `${randomUUID()}.json`);
    await writeFile(temporary, JSON.stringify(state), { flag: "wx" });
    try {
      await rename(temporary, path.join(directory, stateFile));
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  };
  const prepare = async (previous?: InstallState) => {
    const sourceRevision = createHash("sha256")
      .update(await readManifest())
      .update(sharedAssetsDirectory)
      .digest("hex");
    if (previous?.sourceRevision === sourceRevision) return previous;
    const stage = path.join(root, `stage-${randomUUID()}`);
    try {
      await cp(source, stage, {
        recursive: true,
        errorOnExist: true,
        force: false,
        filter: async (file) => {
          if ((await lstat(file)).isSymbolicLink()) throw Error("asset_studio_redirected_source");
          return true;
        },
      });
      const shared = pathToFileURL(sharedAssetsDirectory).href + "/";
      const audio = pathToFileURL(path.resolve(source, "../quick-messages")).href + "/";
      const page = path.join(stage, "index.html");
      const styles = path.join(stage, "assets/product.css");
      await writeFile(
        page,
        (await readFile(page, "utf8"))
          .replaceAll("../app.asar/dist/assets/", shared)
          .replaceAll("../quick-messages/", audio),
      );
      await writeFile(
        styles,
        (await readFile(styles, "utf8")).replaceAll("../../app.asar/dist/assets/", shared),
      );
      const state = { ...previous, sourceRevision, installedAt: previous?.installedAt ?? now() };
      await writeState(stage, state);
      if (previous) await rename(installed, replaced);
      try {
        await rename(stage, installed);
      } catch (error) {
        if (previous) await rename(replaced, installed);
        throw error;
      }
      if (previous) await rm(replaced, { recursive: true, force: true }).catch(() => undefined);
      return state;
    } finally {
      await rm(stage, { recursive: true, force: true }).catch(() => undefined);
    }
  };
  const recover = async () => {
    if (await ownedDirectoryExists(discarded)) await rm(discarded, { recursive: true });
    if (!(await ownedDirectoryExists(replaced))) return;
    if (await ownedDirectoryExists(installed)) {
      await readState();
      await rm(replaced, { recursive: true });
    } else {
      await rename(replaced, installed);
    }
  };

  return {
    async status() {
      const [state, canInstall] = await Promise.all([
        readState(),
        readManifest().then(
          () => true,
          (error) => {
            if (missing(error)) return false;
            throw error;
          },
        ),
      ]);
      return { installed: Boolean(state), canInstall };
    },
    async inspect(cutoff: number) {
      const state = await readState();
      if (!state) return;
      const usage = await inspectStorageDirectory("assetStudio", installed);
      const eligible =
        (state.lastUsedAt ?? state.installedAt) <= cutoff && (await activeLeases()).length === 0;
      return { usage, eligible, lastUsedAt: state.lastUsedAt };
    },
    async install() {
      const release = await lock();
      try {
        await recover();
        await prepare(await readState());
      } finally {
        await release();
      }
    },
    async open() {
      const release = await lock();
      try {
        await recover();
        const previous = await readState();
        if (!previous) throw Error("asset_studio_not_installed");
        const state = await prepare(previous);
        return {
          directory: installed,
          sharedAssetsDirectory,
          release,
          markOpened: async () =>
            writeState(installed, {
              ...state,
              lastUsedAt: Math.max(now(), state.lastUsedAt ?? state.installedAt),
            }),
        };
      } catch (error) {
        await release();
        throw error;
      }
    },
    async clean(cutoff: number, allowed = () => true) {
      const release = await lock();
      try {
        await recover();
        const current = await readState();
        if (!current || (current.lastUsedAt ?? current.installedAt) > cutoff) return;
        const usage = await inspectStorageDirectory("assetStudio", installed);
        if (!allowed()) return;
        // This folder holds only the install payload. Reviews and exported files are elsewhere.
        await rename(installed, discarded);
        await rm(discarded, { recursive: true });
        return usage;
      } finally {
        await release();
      }
    },
  };
}

export type AssetStudioStorage = ReturnType<typeof createAssetStudioStorage>;
