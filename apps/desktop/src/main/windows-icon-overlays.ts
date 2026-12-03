import { parsePowerShellJson, runWindowsPowerShell } from "./windows-command";
import { platformService } from "./platform/PlatformService";
import { runWindowsSystemOperation } from "./windows-system-operation";
import { ICON_OVERLAY_CONTEXT } from "./windows-icon-overlay-scripts";

export interface WindowsIconOverlayStatus {
  supported: boolean;
  hidden: boolean;
  arrowHidden: boolean;
  shieldHidden: boolean;
  externallyManaged?: boolean;
  message: string;
}

const READ_SCRIPT = String.raw`
${ICON_OVERLAY_CONTEXT}
$arrow = Read-OverlayValue $shellKey '29'
$shield = Read-OverlayValue $shellKey '77'
$arrowWinGlow = Test-WinGlowOverlay $arrow
$shieldWinGlow = Test-WinGlowOverlay $shield
$winGlowNeedsRepair = ($arrowWinGlow -and $arrow -notin @($winGlowCurrent, "$winGlowCurrent,0")) -or
  ($shieldWinGlow -and $shield -notin @($winGlowCurrent, "$winGlowCurrent,0")) -or
  (($arrowWinGlow -or $shieldWinGlow) -and -not (Test-Path -LiteralPath $winGlowCurrent -PathType Leaf))
$arrowExternal = $arrowWinGlow -or $null -ne (Read-OverlayValue $userKey '29')
$shieldExternal = $shieldWinGlow -or $null -ne (Read-OverlayValue $userKey '77')
$blankExists = Test-Path -LiteralPath $blank
@{
  arrowHidden = Test-ShangHaoOverlay $arrow
  shieldHidden = Test-ShangHaoOverlay $shield
  configured = ($arrowExternal -or ($blankExists -and $arrow -eq $blank)) -and ($shieldExternal -or ($blankExists -and $shield -eq $blank))
  managedByWinGlow = $arrowWinGlow -or $shieldWinGlow
  winGlowNeedsRepair = $winGlowNeedsRepair
  externallyManaged = $arrowExternal -or $shieldExternal
} | ConvertTo-Json -Compress
`;

export const REFRESH_ICON_CACHE_SCRIPT = String.raw`
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ShangHaoShellChange {
  [DllImport("shell32.dll")]
  public static extern void SHChangeNotify(uint eventId, uint flags, IntPtr item1, IntPtr item2);
}
'@
[ShangHaoShellChange]::SHChangeNotify(0x08000000, 0x2000, [IntPtr]::Zero, [IntPtr]::Zero)
Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\ie4uinit.exe') -ArgumentList '-show' -WindowStyle Hidden
`;

const unsupported = (): WindowsIconOverlayStatus => ({
  supported: false,
  hidden: false,
  arrowHidden: false,
  shieldHidden: false,
  message: "此功能仅支持 Windows。",
});

export const readWindowsIconOverlayStatus = async (): Promise<WindowsIconOverlayStatus> => {
  if (!platformService.isWindows) return unsupported();
  try {
    const parsed = parsePowerShellJson<{
      arrowHidden?: boolean;
      shieldHidden?: boolean;
      configured?: boolean;
      managedByWinGlow?: boolean;
      winGlowNeedsRepair?: boolean;
      externallyManaged?: boolean;
    }>((await runWindowsPowerShell(READ_SCRIPT)).stdout);
    const arrowHidden = parsed.arrowHidden === true;
    const shieldHidden = parsed.shieldHidden === true;
    return {
      supported: true,
      hidden: parsed.configured === true,
      arrowHidden,
      shieldHidden,
      externallyManaged: parsed.externallyManaged,
      message: parsed.winGlowNeedsRepair
        ? "WinGlow 的角标图标需要更新。请使用新版 WinGlow 重新设置。"
        : parsed.managedByWinGlow
          ? "WinGlow 正在管理部分或全部角标，可在 WinGlow 中修改。"
          : parsed.externallyManaged
            ? "当前用户已有图标覆盖设置，上号会保留现有配置。"
            : arrowHidden && shieldHidden
              ? "已设置隐藏快捷方式标记。"
              : "快捷方式标记未全部隐藏。",
    };
  } catch {
    return {
      supported: true,
      hidden: false,
      arrowHidden: false,
      shieldHidden: false,
      message: "无法读取桌面图标标记状态。",
    };
  }
};

export const setWindowsIconOverlaysHidden = async (
  hidden: boolean,
): Promise<WindowsIconOverlayStatus> => {
  if (!platformService.isWindows) return unsupported();
  const current = await readWindowsIconOverlayStatus();
  if (hidden ? current.hidden : !current.arrowHidden && !current.shieldHidden) return current;
  await runWindowsSystemOperation(hidden ? "icon-hide" : "icon-restore");
  await runWindowsPowerShell(REFRESH_ICON_CACHE_SCRIPT).catch(() => undefined);
  return readWindowsIconOverlayStatus();
};
