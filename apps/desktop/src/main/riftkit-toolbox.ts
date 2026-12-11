import { execFile, spawn } from "node:child_process";
import { lstat, mkdtemp, open, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import type { ToolboxTheme, ToolboxToolStatus, ToolboxUpdateStatus } from "@private-voice/shared";
import { platformService } from "./platform/PlatformService";
import {
  downloadRiftKitInstaller,
  bootstrapRiftKitInstaller,
  riftKitInstallerName,
} from "./riftkit-installer";
import { riftKitVersion, withRiftKit } from "./riftkit-pipe";
import { fetchRiftKitRelease, type RiftKitRelease } from "./riftkit-updates";
import { launchManagedRiftKit } from "./riftkit-managed-process";
import type { ManagedRiftKit, RiftKitLaunchScope } from "./riftkit-session";

const exec = promisify(execFile);
const exeName = "ShangHao-RiftKit.exe";
const phases = new Set(["idle", "checking", "available", "downloading", "staged", "failed"]);
const versionRegistryPath =
  "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ShangHaoRiftKit";
const registryQuery = [
  "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)",
  "$install=Get-ItemProperty -LiteralPath 'HKCU:\\Software\\ShangHao-RiftKit' -ErrorAction SilentlyContinue",
  `$product=Get-ItemProperty -LiteralPath '${versionRegistryPath}' -ErrorAction SilentlyContinue`,
  "function Get-RiftKitVersion($directory) {",
  "  if ($directory -match '^[A-Z]:[\\\\/]') {",
  `    $exe=Get-Item -LiteralPath (Join-Path $directory '${exeName}') -ErrorAction SilentlyContinue`,
  "    if ($exe) { $exe.VersionInfo.ProductVersion }",
  "  }",
  "}",
  "$defaultDir=Join-Path $env:LOCALAPPDATA 'Programs\\ShangHao-RiftKit'",
  "@{ directory=$install.InstallDir; version=$product.DisplayVersion; uninstall=$product.UninstallString; executableVersion=(Get-RiftKitVersion $install.InstallDir); defaultExecutableVersion=(Get-RiftKitVersion $defaultDir) } | ConvertTo-Json -Compress",
].join("\n");
type Registration = {
  directory?: unknown;
  version?: unknown;
  uninstall?: unknown;
  executableVersion?: unknown;
  defaultExecutableVersion?: unknown;
};
type Installation = { executable: string; installedVersion?: string; uninstaller?: string };

const supported = () => platformService.isWindows && process.arch === "x64";
const readWindows = (query: string) =>
  exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], {
    windowsHide: true,
    timeout: 3500,
    maxBuffer: 16 * 1024,
  });
const isRunning = () =>
  readWindows(
    "[bool](Get-Process -Name 'ShangHao-RiftKit','ShangHao-RiftKit-*-win64','riftkit-updater' -ErrorAction SilentlyContinue)",
  )
    .then(({ stdout }) => stdout.trim() !== "False")
    .catch(() => true);

function readUpdate(input: Record<string, unknown>): ToolboxUpdateStatus | undefined {
  if (typeof input.phase !== "string" || !phases.has(input.phase)) return;
  return {
    phase: input.phase as ToolboxUpdateStatus["phase"],
    latestVersion: riftKitVersion(input.latestVersion),
    message: typeof input.message === "string" ? input.message.slice(0, 160) : undefined,
  };
}

function runExecutable(executable: string, options?: { silent?: boolean }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, options?.silent ? ["/S"] : [], {
      cwd: path.dirname(executable),
      shell: false,
      detached: true,
      stdio: "ignore",
      windowsHide: options?.silent === true,
    });
    child.once("error", reject);
    if (options)
      child.once("exit", (code) => {
        if (code === 0) resolve();
        else reject(new Error("riftkit_setup_incomplete"));
      });
    else
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
  });
}

type ToolboxOperations = {
  readInstallation?: () => Promise<Installation | undefined>;
  readPairingToken?: () => Promise<string | undefined>;
  fetchRelease: typeof fetchRiftKitRelease;
  isRunning: typeof isRunning;
  run: typeof runExecutable;
  download: typeof downloadRiftKitInstaller;
};

export class RiftKitToolbox {
  constructor(
    private readonly hostVersion: string,
    private readonly deferBackgroundDownload = () => false,
    private readonly operations: ToolboxOperations = {
      fetchRelease: fetchRiftKitRelease,
      isRunning,
      run: runExecutable,
      download: downloadRiftKitInstaller,
    },
  ) {}

  private operation?: Promise<ToolboxToolStatus>;
  private installation?: ToolboxToolStatus["installation"];
  private checkedAt?: number;
  private lastReleaseCheck = 0;
  private releaseCheck?: Promise<void>;
  private available?: RiftKitRelease;
  private publishedVersion?: string;
  private lastUpgradeFailure = 0;
  private registry?: {
    time: number;
    query: Promise<Registration>;
  };

  start(): () => void {
    if (!supported()) return () => undefined;
    const tick = () => {
      if (this.operation) return;
      void this.refreshRelease()
        .then(() => {
          if (
            !this.operation &&
            this.available &&
            !this.deferBackgroundDownload() &&
            Date.now() - this.lastUpgradeFailure >= 5 * 60_000
          )
            return this.applyUpdate(true);
        })
        .catch(() => undefined);
    };
    const startup = setTimeout(tick, 8000);
    const poll = setInterval(tick, 30_000);
    startup.unref();
    poll.unref();
    return () => {
      clearTimeout(startup);
      clearInterval(poll);
    };
  }

  private async installed(): Promise<Installation | undefined> {
    if (this.operations.readInstallation) return this.operations.readInstallation();
    if (!this.registry || Date.now() - this.registry.time > 30_000)
      this.registry = {
        time: Date.now(),
        query: readWindows(registryQuery)
          .then(({ stdout }) => (JSON.parse(stdout) ?? {}) as Registration)
          .catch(() => ({})),
      };
    const registration = await this.registry.query;
    const localAppData = process.env.LOCALAPPDATA;
    const directories = [
      registration.directory,
      localAppData && path.join(localAppData, "Programs", "ShangHao-RiftKit"),
    ];
    for (const directory of directories) {
      if (typeof directory !== "string" || !/^[A-Z]:[\\/]/i.test(directory)) continue;
      const executable = path.join(directory, exeName);
      if ((await lstat(executable).catch(() => undefined))?.isFile()) {
        const registered = directory === registration.directory;
        const uninstaller = path.join(directory, "Uninstall.exe");
        const uninstallRegistered =
          registered &&
          typeof registration.uninstall === "string" &&
          registration.uninstall.trim().toLowerCase() === `"${uninstaller.toLowerCase()}"`;
        return {
          executable,
          // RiftKit's own updater can replace the executable without touching the registry.
          installedVersion: registered
            ? (riftKitVersion(registration.executableVersion) ??
              riftKitVersion(registration.version))
            : riftKitVersion(registration.defaultExecutableVersion),
          uninstaller:
            uninstallRegistered && (await lstat(uninstaller).catch(() => undefined))?.isFile()
              ? uninstaller
              : undefined,
        };
      }
    }
    return undefined;
  }

  private async pairingToken() {
    if (this.operations.readPairingToken) return this.operations.readPairingToken();
    const localAppData = process.env.LOCALAPPDATA;
    if (!localAppData) return;
    const tokenFile = path.join(localAppData, "ShangHao-LoL", "host_pairing_token.txt");
    const file = await open(tokenFile, "r").catch(() => undefined);
    if (!file) return;
    try {
      const buffer = Buffer.alloc(64);
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      return buffer.subarray(0, bytesRead).toString("utf8").trim();
    } catch {
      return undefined;
    } finally {
      await file.close().catch(() => undefined);
    }
  }

  private async connect(action: "status" | "check" | "shutdown" | ToolboxTheme = "status") {
    const token = await this.pairingToken();
    if (!token || !/^[a-f0-9]{48}$/i.test(token)) return;
    return withRiftKit(token, this.hostVersion, async (installedVersion, request, capabilities) => {
      if (action === "shutdown") {
        if (!capabilities.includes("requestShutdown")) return;
        await request("requestShutdown");
        return { installedVersion, update: undefined };
      }
      if (action !== "status" && action !== "check") {
        if (capabilities.includes("showWindow")) await request("showWindow");
        else if (capabilities.includes("focusWindow")) await request("focusWindow");
        else return;
        if (capabilities.includes("setTheme"))
          await request("setTheme", { theme: action }).catch(() => undefined);
      }
      const needsCheck =
        action !== "status" &&
        (action === "check" || !this.checkedAt || Date.now() - this.checkedAt > 6 * 3600_000);
      if (needsCheck && capabilities.includes("checkUpdate")) {
        const check = await request("checkUpdate").catch((error: unknown) => {
          if (action === "check") throw error;
          return undefined;
        });
        if (check?.started === true) this.checkedAt = Date.now();
        else if (action === "check") throw new Error("riftkit_update_not_started");
      }
      const status = capabilities.includes("getUpdateStatus")
        ? await request("getUpdateStatus").catch(() => undefined)
        : undefined;
      return { installedVersion, update: status ? readUpdate(status) : undefined };
    }).catch(() => undefined);
  }

  async launchForLeague(
    stillWanted: () => boolean,
    retryAfterOperation: () => void,
  ): Promise<ManagedRiftKit | undefined> {
    if (!supported() || !stillWanted()) return;
    const installed = await this.installed();
    if (!stillWanted()) return;
    const running = installed && !this.operation && (await this.operations.isRunning());
    if (running || !stillWanted()) return;
    if (this.operation) {
      void this.operation.then(retryAfterOperation, retryAfterOperation);
      return;
    }
    if (!installed) return;
    return launchManagedRiftKit(installed.executable, () => this.connect("shutdown"));
  }

  async status(): Promise<ToolboxToolStatus> {
    const installerVersion = this.firstInstaller().version;
    if (!supported()) return { availability: "unsupported", installerVersion };
    const [connected, installed] = await Promise.all([this.connect(), this.installed()]);
    const installedVersion = connected?.installedVersion ?? installed?.installedVersion;
    let update = connected?.update;
    if (
      installedVersion &&
      this.available &&
      semver.gt(this.available.version, installedVersion) &&
      (!update ||
        update.phase === "idle" ||
        update.phase === "failed" ||
        update.phase === "available")
    ) {
      update = { phase: "available", latestVersion: this.available.version };
    } else if (
      installedVersion &&
      this.publishedVersion &&
      semver.gt(this.publishedVersion, installedVersion) &&
      (!update || update.phase === "idle")
    ) {
      update = { phase: "pending_signature", latestVersion: this.publishedVersion };
    }
    return {
      availability: connected ? "connected" : installed ? "installed" : "not-installed",
      installerVersion,
      installedVersion,
      canUninstall: Boolean(installed?.uninstaller),
      installation: this.installation,
      update,
    };
  }

  async open(theme: ToolboxTheme, scope?: RiftKitLaunchScope): Promise<ToolboxToolStatus> {
    const current = await this.status();
    if (current.availability === "unsupported" || this.operation) return current;
    const connected = await this.connect(theme);
    if (connected)
      return {
        ...current,
        ...connected,
        availability: "connected",
        update: current.update ?? connected.update,
      };
    const installed = await this.installed();
    if (!installed) return current;
    const managed = scope && !(await this.operations.isRunning());
    if (this.operation) return this.status();
    if (scope && !scope.stillWanted()) return current;
    if (managed) {
      await scope.adopt(
        await launchManagedRiftKit(installed.executable, () => this.connect("shutdown")),
      );
      if (!scope.stillWanted()) return current;
    } else {
      await this.operations.run(installed.executable);
    }
    // New installs can start serving the pipe just after the native window appears.
    for (let attempt = 0; attempt < 4; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      const started = await this.connect(theme);
      if (started)
        return {
          ...current,
          ...started,
          availability: "connected",
          update: current.update ?? started.update,
        };
    }
    return current;
  }

  private refreshRelease(): Promise<void> {
    if (this.releaseCheck) return this.releaseCheck;
    if (Date.now() - this.lastReleaseCheck < 30 * 60_000) return Promise.resolve();
    this.lastReleaseCheck = Date.now();
    this.releaseCheck = (async () => {
      await this.connect("check");
      try {
        const release = await this.operations.fetchRelease();
        this.publishedVersion = release.publishedVersion;
        this.available = release.verified;
      } catch {
        // Keep the last verified signed release and retry after a transient outage.
        this.lastReleaseCheck -= 29 * 60_000;
      }
    })().finally(() => {
      this.releaseCheck = undefined;
    });
    return this.releaseCheck;
  }

  private runOperation(task: () => Promise<ToolboxToolStatus>): Promise<ToolboxToolStatus> {
    if (this.operation) return Promise.reject(new Error("riftkit_operation_in_progress"));
    this.operation = task().finally(() => {
      this.installation = undefined;
      this.operation = undefined;
    });
    return this.operation;
  }

  private firstInstaller(): RiftKitRelease {
    return this.available && semver.gte(this.available.version, bootstrapRiftKitInstaller.version)
      ? this.available
      : bootstrapRiftKitInstaller;
  }

  install(): Promise<ToolboxToolStatus> {
    return this.runOperation(async () => {
      const status = await this.status();
      if (status.availability !== "not-installed") return status;
      await this.refreshRelease();
      return this.installRelease(this.firstInstaller(), false);
    });
  }

  update(): Promise<ToolboxToolStatus> {
    return this.applyUpdate(false);
  }

  private applyUpdate(background: boolean): Promise<ToolboxToolStatus> {
    return this.runOperation(async () => {
      if (!supported()) return this.status();
      // The running tool owns its updater and can check its own feed even when
      // the host has no signed installer metadata available.
      if (!background && (await this.operations.isRunning())) {
        await this.connect("check");
        return this.status();
      }
      await this.refreshRelease();
      const release = this.available;
      if (
        !release ||
        (background &&
          (this.deferBackgroundDownload() || Date.now() - this.lastUpgradeFailure < 5 * 60_000))
      )
        return this.status();
      const installed = await this.installed();
      if (!installed?.installedVersion || !semver.gt(release.version, installed.installedVersion))
        return this.status();
      if (await this.operations.isRunning()) {
        if (!background) await this.connect("check");
        return this.status();
      }
      try {
        return await this.installRelease(release, true, background);
      } catch (error) {
        this.lastUpgradeFailure = Date.now();
        throw error;
      }
    });
  }

  uninstall(): Promise<ToolboxToolStatus> {
    return this.runOperation(async () => {
      const installed = supported() ? await this.installed() : undefined;
      if (!installed?.uninstaller) throw new Error("riftkit_uninstall_unavailable");
      if (await this.operations.isRunning()) throw new Error("riftkit_in_use");
      await this.operations.run(installed.uninstaller, {});
      for (let retry = 0; retry < 5; retry++) {
        this.registry = undefined;
        if (!(await this.installed())) break;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      return this.status();
    });
  }

  private async installRelease(
    release: RiftKitRelease,
    silent: boolean,
    background = false,
  ): Promise<ToolboxToolStatus> {
    const directory = await mkdtemp(path.join(tmpdir(), "shanghao-riftkit-"));
    const executable = path.join(directory, riftKitInstallerName(release.version));
    try {
      this.installation = { phase: "download", percent: 0 };
      await this.operations.download(executable, undefined, release, (percent) => {
        this.installation = { phase: "download", percent };
      });
      if (silent) {
        this.registry = undefined;
        const installed = await this.installed();
        if (
          !installed?.installedVersion ||
          !semver.gt(release.version, installed.installedVersion) ||
          (background && this.deferBackgroundDownload()) ||
          (await this.operations.isRunning())
        ) {
          this.installation = undefined;
          return this.status();
        }
      }
      this.installation = { phase: "setup", percent: 100 };
      await this.operations.run(executable, { silent });
      this.installation = undefined;
      this.registry = undefined;
      const status = await this.status();
      if (silent && status.installedVersion !== release.version)
        throw new Error("riftkit_update_install_not_verified");
      return status;
    } finally {
      await unlink(executable).catch(() => undefined);
      await rmdir(directory).catch(() => undefined);
    }
  }
}
