import { execFile, spawn } from "node:child_process";
import { dirname } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { promisify } from "node:util";
import { RIFTKIT_PIPE_NAME } from "./riftkit-pipe";
import type { ManagedRiftKit } from "./riftkit-session";

const exec = promisify(execFile);
const probe = (pipeName: string) =>
  [
    "Add-Type -TypeDefinition @'",
    "using System.Runtime.InteropServices;",
    "using Microsoft.Win32.SafeHandles;",
    "public class RiftKitPipeOwner {",
    '  [DllImport("kernel32.dll", SetLastError = true)]',
    "  public static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe, out uint id);",
    "}",
    "'@",
    `$pipe = [System.IO.Pipes.NamedPipeClientStream]::new('.', '${pipeName}', 'InOut')`,
    "try {",
    "  $pipe.Connect(1800)",
    "  $owner = [uint32]0",
    "  if ([RiftKitPipeOwner]::GetNamedPipeServerProcessId($pipe.SafePipeHandle, [ref]$owner)) { $owner }",
    "} finally { $pipe.Dispose() }",
  ].join("\n");

const run = (script: string) =>
  exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    timeout: 3500,
    maxBuffer: 4096,
  })
    .then(({ stdout }) => stdout.trim())
    .catch(() => "");

export async function readRiftKitPipeOwner(
  pipeName = RIFTKIT_PIPE_NAME,
): Promise<number | undefined> {
  if (!/^[a-z0-9.-]{1,100}$/i.test(pipeName)) return;
  const pid = Number(await run(probe(pipeName)));
  return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined;
}

export async function launchManagedRiftKit(
  executable: string,
  requestShutdown: () => Promise<unknown>,
): Promise<ManagedRiftKit> {
  const child = spawn(executable, [], {
    cwd: dirname(executable),
    shell: false,
    detached: true,
    stdio: "ignore",
  });
  let running = true;
  const exited = new Promise<void>((resolve) => {
    child.once("exit", () => {
      running = false;
      resolve();
    });
    child.once("error", () => {
      running = false;
      resolve();
    });
  });
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  child.unref();
  const pid = child.pid;
  return {
    isRunning: () => running,
    close: async () => {
      if (!running || !pid) return;
      // The single-instance app can be started independently. Match the actual
      // pipe server to the original child before sending a process-wide command.
      if ((await readRiftKitPipeOwner()) === pid && running) {
        await requestShutdown().catch(() => undefined);
        await Promise.race([exited, pause(800)]);
      }
      if (!running) return;
      await run(
        [
          "$deadline = [DateTime]::UtcNow.AddMilliseconds(1500)",
          "do {",
          `  $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue`,
          "  if (!$p -or $p.ProcessName -ne 'ShangHao-RiftKit') { break }",
          "  if ($p.CloseMainWindow()) { break }",
          "  Start-Sleep -Milliseconds 150",
          "} while ([DateTime]::UtcNow -lt $deadline)",
        ].join("\n"),
      );
      await Promise.race([exited, pause(800)]);
    },
  };
}
