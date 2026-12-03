import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeWindowsSystemOperation,
  runWindowsSystemOperation,
} from "../src/main/windows-system-operation";
import { runWindowsPowerShell, parsePowerShellJson } from "../src/main/windows-command";
import { assertSystemOperationSender } from "../src/main/windows-integration-ipc";
import { toUserFacingError } from "../src/renderer/src/utils/userFacingError";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { windowsSystemScript } from "../src/main/windows-system-scripts";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import path from "node:path";

const executable = "C:\\Apps\\O'Brian $notCode\\ShangHao.exe";
const command = (operation: Parameters<typeof encodeWindowsSystemOperation>[0]) =>
  Buffer.from(
    encodeWindowsSystemOperation(operation, executable, Date.now() + 90_000),
    "base64",
  ).toString("utf16le");

test(
  "firewall repair supplies all four display names without touching Windows rules",
  { skip: process.platform !== "win32" },
  async () => {
    const mocks = String.raw`
$script:createdNames = @()
function Get-NetFirewallRule { param($Group, $ErrorAction) @() }
function Remove-NetFirewallRule { param($ErrorAction) }
function New-NetFirewallRule {
  param($Name, $DisplayName, $Group, $Direction, $Action, $Enabled, $Profile, $Program, $Protocol, $EdgeTraversalPolicy)
  if (-not $Name -or -not $DisplayName -or -not $Program) { throw 'missing_firewall_parameter' }
  $script:createdNames += $DisplayName
}
`;
    const result = await runWindowsPowerShell(
      `${mocks}\n${windowsSystemScript("firewall-repair")}\n@($script:createdNames) | ConvertTo-Json -Compress`,
      { SHANGHAO_FIREWALL_OPERATION: "repair", SHANGHAO_FIREWALL_EXE: process.execPath },
    );
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.deepEqual(JSON.parse(lines.at(-1)!), [
      "ShangHao UDP Inbound",
      "ShangHao UDP Outbound",
      "ShangHao TCP Inbound",
      "ShangHao TCP Outbound",
    ]);
  },
);

test(
  "icon changes back up and restore both values without overwriting another tool",
  { skip: process.platform !== "win32" },
  async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "shanghao-icon-test-"));
    const root = `Registry::HKEY_CURRENT_USER\\Software\\ShangHaoIconTest-${randomUUID()}`;
    const shell = `${root}\\shell`,
      backup = `${root}\\backup`;
    const isolate = (script: string) =>
      script
        .replaceAll(
          "Registry::HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Icons",
          shell,
        )
        .replaceAll(
          "Registry::HKEY_LOCAL_MACHINE\\SOFTWARE\\Sober\\ShangHao\\IconOverlayBackup",
          backup,
        )
        .replace(
          "Registry::HKEY_CURRENT_USER\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Icons",
          `${root}\\userShell`,
        );
    const setup = `New-Item -Path '${shell}' -Force | Out-Null\nNew-ItemProperty -LiteralPath '${shell}' -Name '29' -PropertyType ExpandString -Value '%SystemRoot%\\original.dll,2' -Force | Out-Null\nNew-ItemProperty -LiteralPath '${shell}' -Name '77' -PropertyType String -Value 'original-shield' -Force | Out-Null`;
    try {
      const apply = isolate(windowsSystemScript("icon-hide"));
      const restore = isolate(windowsSystemScript("icon-restore"));
      const script = `
$ErrorActionPreference='Stop'
$env:ProgramData=$env:SHANGHAO_ICON_TEST_DIR
function Apply-Test { ${apply} }
function Restore-Test { ${restore} }
try {
  ${setup}
  Apply-Test
  Apply-Test
  Restore-Test
  $k=Get-Item -LiteralPath '${shell}'
  $arrow=$k.GetValue('29',$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  $kind=[string]$k.GetValueKind('29')
  $shield=$k.GetValue('77')
  Apply-Test
  New-ItemProperty -LiteralPath '${shell}' -Name '77' -PropertyType String -Value 'other-tool' -Force | Out-Null
  Restore-Test
  $other=$k.GetValue('77')
  $backupPreserved=(Get-Item -LiteralPath '${backup}').GetValue('Exists77') -eq 1
  $peerArrow=(Join-Path $env:SystemRoot 'WinGlow-TransparentOverlay-v2.ico') + ',0'
  $peerShield=(Join-Path $env:SystemRoot 'WinGlow-TransparentOverlay-v4.ico') + ',0'
  New-ItemProperty -LiteralPath '${shell}' -Name '29' -PropertyType String -Value $peerArrow -Force | Out-Null
  New-ItemProperty -LiteralPath '${shell}' -Name '77' -PropertyType String -Value $peerShield -Force | Out-Null
  Apply-Test
  $preservedOnApply=$k.GetValue('29') -eq $peerArrow -and $k.GetValue('77') -eq $peerShield
  Restore-Test
  $preservedOnRestore=$k.GetValue('29') -eq $peerArrow -and $k.GetValue('77') -eq $peerShield
  @{arrow=$arrow;kind=$kind;shield=$shield;other=$other;backupPreserved=$backupPreserved;preservedOnApply=$preservedOnApply;preservedOnRestore=$preservedOnRestore} | ConvertTo-Json -Compress
} finally { Remove-Item -LiteralPath '${root}' -Recurse -Force -ErrorAction SilentlyContinue }`;
      const result = parsePowerShellJson<{
        arrow: string;
        kind: string;
        shield: string;
        other: string;
        backupPreserved: boolean;
        preservedOnApply: boolean;
        preservedOnRestore: boolean;
      }>((await runWindowsPowerShell(script, { SHANGHAO_ICON_TEST_DIR: dir })).stdout);
      assert.deepEqual(result, {
        arrow: "%SystemRoot%\\original.dll,2",
        kind: "ExpandString",
        shield: "original-shield",
        other: "other-tool",
        backupPreserved: true,
        preservedOnApply: true,
        preservedOnRestore: true,
      });
      const rendering = parsePowerShellJson<{ visiblePixels: number; loadedSizes: number[] }>(
        (
          await runWindowsPowerShell(
            String.raw`
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TestIconNative {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  public static extern IntPtr LoadImage(IntPtr instance, string path, uint type, int width, int height, uint flags);
  [DllImport("user32.dll")]
  public static extern bool DestroyIcon(IntPtr icon);
}
'@
$path=Join-Path $env:SHANGHAO_ICON_TEST_DIR 'ShangHao\transparent-overlay-v3.ico'
$background=[System.Drawing.Color]::Fuchsia
$visiblePixels=0
$loadedSizes=@()
foreach ($size in @(16,32,64,128,256)) {
  $handle=[TestIconNative]::LoadImage([IntPtr]::Zero,$path,1,$size,$size,0x10)
  if ($handle -eq [IntPtr]::Zero) { throw "native_icon_load_failed_$size" }
  $icon=[System.Drawing.Icon]::FromHandle($handle)
  $bitmap=[System.Drawing.Bitmap]::new($size,$size,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics=[System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear($background)
  $graphics.DrawIcon($icon,0,0)
  for ($y=0;$y -lt $size;$y++) { for ($x=0;$x -lt $size;$x++) {
    $pixel=$bitmap.GetPixel($x,$y)
    if ($pixel.A -ne 255 -or $pixel.R -lt 254 -or $pixel.G -gt 1 -or $pixel.B -lt 254) { $visiblePixels++ }
  }}
  $loadedSizes+=$size
  $graphics.Dispose(); $bitmap.Dispose(); $icon.Dispose()
  [void][TestIconNative]::DestroyIcon($handle)
}
@{visiblePixels=$visiblePixels;loadedSizes=$loadedSizes} | ConvertTo-Json -Compress
`,
            { SHANGHAO_ICON_TEST_DIR: dir },
          )
        ).stdout,
      );
      assert.equal(
        rendering.visiblePixels,
        131,
        "Windows must draw the small pale mark and keep all other pixels transparent",
      );
      assert.deepEqual(rendering.loadedSizes, [16, 32, 64, 128, 256]);
      const icon = await readFile(path.join(dir, "ShangHao", "transparent-overlay-v3.ico"));
      assert.equal(icon.readUInt16LE(0), 0, "ICO reserved field");
      assert.equal(icon.readUInt16LE(2), 1, "ICO resource type");
      const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
      assert.equal(icon.readUInt16LE(4), sizes.length);
      for (const [index, size] of sizes.entries()) {
        const entry = 6 + index * 16;
        const offset = icon.readUInt32LE(entry + 12);
        const xor = offset + 40;
        const mask = xor + size * size * 4;
        assert.equal(icon[entry], size % 256);
        assert.equal(icon.readUInt16LE(entry + 6), 32);
        assert.equal(icon.readInt32LE(offset + 8), size * 2);
        const side = Math.max(1, Math.floor(size / 24));
        const stride = Math.ceil(size / 32) * 4;
        let markedPixels = 0;
        for (let y = 0; y < size; y += 1) {
          for (let x = 0; x < size; x += 1) {
            const marked = x >= 1 && x <= side && y >= 1 && y <= side;
            const pixel = icon.readUInt32LE(xor + (y * size + x) * 4);
            const maskOpaque =
              (icon[mask + y * stride + Math.floor(x / 8)] & (128 >> (x % 8))) === 0;
            assert.equal(pixel, marked ? 0xffe1ebf6 : 0);
            assert.equal(maskOpaque, marked);
            markedPixels += Number(maskOpaque);
          }
        }
        assert.equal(markedPixels, side * side);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

test("privileged commands are a fixed vocabulary with literal Main-owned paths", () => {
  assert.throws(
    () => encodeWindowsSystemOperation("arbitrary-script" as never, executable, 1),
    /invalid_windows_system_operation/,
  );
  for (const target of [
    "relative.exe",
    "\\\\host\\share\\ShangHao.exe",
    "C:\\bad\n\\a.exe",
    "C:\\Apps\\a.cmd",
  ])
    assert.throws(
      () => encodeWindowsSystemOperation("firewall-repair", target, 1),
      /invalid_windows_system_target/,
    );
  const repair = command("firewall-repair");
  assert.match(repair, /O''Brian \$notCode/);
  assert.match(repair, /Wait-Job -Job \$job -Timeout 60/);
  assert.match(repair, /Stop-Job -Job \$job/);
  assert.match(repair, /ToUnixTimeMilliseconds/);
  assert.match(repair, /SHANGHAO_FIREWALL_OPERATION = 'repair'/);
});

test("UAC success, cancellation and timeout have bounded, distinct outcomes", async () => {
  let timeout: number | undefined;
  await runWindowsSystemOperation(
    "firewall-repair",
    async (script, _env, budget) => {
      timeout = budget;
      assert.match(script, /-Verb RunAs -WindowStyle Hidden/);
      assert.match(script, /Join-Path \$PSHOME 'powershell.exe'/);
      return { stdout: '{"code":0}', stderr: "" };
    },
    executable,
  );
  assert.equal(timeout, 160_000);
  for (const [code, expected] of [
    [1223, "windows_uac_cancelled"],
    [124, "windows_system_timeout"],
    [1, "windows_system_operation_failed"],
  ] as const)
    await assert.rejects(
      runWindowsSystemOperation(
        "icon-hide",
        async () => ({ stdout: JSON.stringify({ code }), stderr: "" }),
        executable,
      ),
      new RegExp(expected),
    );
  assert.equal(
    toUserFacingError(new Error("windows_uac_cancelled"), "settings").title,
    "已取消系统授权",
  );
});

test("only the live main-window frame may request system writes", () => {
  const frame = {};
  const contents = { mainFrame: frame };
  const window = { isDestroyed: () => false, webContents: contents } as unknown as BrowserWindow;
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  assert.doesNotThrow(() => assertSystemOperationSender(event, window));
  assert.throws(() => assertSystemOperationSender(event, null), /untrusted/);
  assert.throws(
    () => assertSystemOperationSender({ ...event, senderFrame: {} } as IpcMainInvokeEvent, window),
    /untrusted/,
  );
  assert.throws(
    () => assertSystemOperationSender({ ...event, sender: {} } as IpcMainInvokeEvent, window),
    /untrusted/,
  );
});

test(
  "Windows parses every fixed privileged script without running it or changing system settings",
  { skip: process.platform !== "win32" },
  async () => {
    const operations = ["firewall-repair", "firewall-remove", "icon-hide", "icon-restore"] as const;
    // Parse separately to stay below the Windows command-line length limit.
    for (const operation of operations) {
      const encoded = encodeWindowsSystemOperation(operation, executable, Date.now() + 90_000);
      const result = await runWindowsPowerShell(
        `
      $source = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${encoded}'))
      $tokens = $null; $parseErrors = $null
      $null = [System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$parseErrors)
      @{ errors = $parseErrors.Count } | ConvertTo-Json -Compress
    `,
        {},
        60_000,
      );
      const parsed = parsePowerShellJson<{ errors: number }>(result.stdout);
      assert.equal(parsed.errors, 0);
    }
  },
);
