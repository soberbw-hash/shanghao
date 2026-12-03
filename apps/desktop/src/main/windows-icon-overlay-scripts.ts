export const ICON_OVERLAY_CONTEXT = String.raw`
$shellKey = 'Registry::HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\Shell Icons'
$userKey = 'Registry::HKEY_CURRENT_USER\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\Shell Icons'
$backupKey = 'Registry::HKEY_LOCAL_MACHINE\SOFTWARE\Sober\ShangHao\IconOverlayBackup'
$blank = Join-Path $env:ProgramData 'ShangHao\transparent-overlay-v3.ico'
$alphaBlank = Join-Path $env:ProgramData 'ShangHao\transparent-overlay-v2.ico'
$oldBlank = Join-Path $env:ProgramData 'ShangHao\transparent-overlay.ico'
$legacyBlank = '%SystemRoot%\System32\imageres.dll,197'
$winGlowOld = Join-Path $env:SystemRoot 'WinGlow-TransparentOverlay.ico'
$winGlowMask = Join-Path $env:SystemRoot 'WinGlow-TransparentOverlay-v2.ico'
$winGlowAlpha = Join-Path $env:SystemRoot 'WinGlow-TransparentOverlay-v3.ico'
$winGlowCurrent = Join-Path $env:SystemRoot 'WinGlow-TransparentOverlay-v4.ico'
function Read-OverlayValue($key, $name) {
  if (Test-Path -LiteralPath $key) {
    (Get-Item -LiteralPath $key).GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  }
}
function Test-ShangHaoOverlay($value) {
  $value -in @($blank, "$blank,0", $alphaBlank, "$alphaBlank,0", $oldBlank, "$oldBlank,0", $legacyBlank)
}
function Test-WinGlowOverlay($value) {
  $value -in @($winGlowOld, "$winGlowOld,0", $winGlowMask, "$winGlowMask,0", $winGlowAlpha, "$winGlowAlpha,0", $winGlowCurrent, "$winGlowCurrent,0")
}
`;

const WITH_ICON_LOCK = String.raw`
$lock = New-Object System.Threading.Mutex($false, 'Global\SoberShellIconOverlaysV1')
$acquired = $false
try {
  try { $acquired = $lock.WaitOne(10000) }
  catch [System.Threading.AbandonedMutexException] { $acquired = $true }
  if (-not $acquired) { throw 'icon_overlay_busy' }
  Invoke-IconChange
} finally {
  if ($acquired) { $lock.ReleaseMutex() }
  $lock.Dispose()
}
`;

export const WRITE_TRANSPARENT_ICON = String.raw`
$iconDir = Split-Path -Parent $blank
New-Item -Path $iconDir -ItemType Directory -Force | Out-Null
# Explorer can draw an effectively empty overlay as black in large icon views.
# A tiny pale mark keeps each frame non-empty. Its AND mask matches its alpha.
$sizes = @(16,20,24,32,40,48,64,96,128,256)
$directory = [IO.MemoryStream]::new()
$frames = [IO.MemoryStream]::new()
$entries = [IO.BinaryWriter]::new($directory)
$dib = [IO.BinaryWriter]::new($frames)
try {
  $entries.Write([uint16]0)
  $entries.Write([uint16]1)
  $entries.Write([uint16]$sizes.Length)
  foreach ($size in $sizes) {
    $pixels = $size * $size * 4
    $maskStride = [int][Math]::Ceiling($size / 32.0) * 4
    $maskLength = $maskStride * $size
    $entries.Write([byte[]]@(($size % 256),($size % 256),0,0,1,0,32,0))
    $entries.Write([int](40 + $pixels + $maskLength))
    $entries.Write([int](6 + 16 * $sizes.Length + $frames.Length))
    $dib.Write([int]40)
    $dib.Write([int]$size)
    $dib.Write([int](2 * $size))
    $dib.Write([uint16]1)
    $dib.Write([uint16]32)
    $dib.Write([int]0)
    $dib.Write([int]$pixels)
    $dib.Write([byte[]]::new(16))
    $image = [byte[]]::new($pixels)
    $mask = [byte[]]::new($maskLength)
    for ($index = 0; $index -lt $maskLength; $index++) { $mask[$index] = 255 }
    $markSide = [int][Math]::Max(1, [Math]::Floor($size / 24.0))
    for ($y = 1; $y -le $markSide; $y++) {
      for ($x = 1; $x -le $markSide; $x++) {
        $pixel = ($y * $size + $x) * 4
        [Array]::Copy([byte[]]@(246,235,225,255), 0, $image, $pixel, 4)
        $maskByte = $y * $maskStride + [int][Math]::Floor($x / 8.0)
        $mask[$maskByte] = $mask[$maskByte] -band (255 -bxor (128 -shr ($x % 8)))
      }
    }
    $dib.Write($image)
    $dib.Write($mask)
  }
  $entries.Write($frames.ToArray())
  $temporary = "$blank.$([guid]::NewGuid().ToString('N')).tmp"
  $previous = "$temporary.previous"
  try {
    [IO.File]::WriteAllBytes($temporary, $directory.ToArray())
    if ([IO.File]::Exists($blank)) { [IO.File]::Replace($temporary, $blank, $previous) }
    else { [IO.File]::Move($temporary, $blank) }
  } finally {
    if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    if ([IO.File]::Exists($previous)) { [IO.File]::Delete($previous) }
  }
} finally { $dib.Dispose(); $entries.Dispose() }
`;

export const APPLY_SCRIPT = String.raw`
${ICON_OVERLAY_CONTEXT}
function Invoke-IconChange {
  $targets = foreach ($name in @('29','77')) {
    if ($null -eq (Read-OverlayValue $userKey $name) -and
        -not (Test-WinGlowOverlay (Read-OverlayValue $shellKey $name))) { $name }
  }
  if (-not $targets) { return }
  ${WRITE_TRANSPARENT_ICON}
  if (-not (Test-Path -LiteralPath $shellKey)) { New-Item -Path $shellKey -Force | Out-Null }
  if (-not (Test-Path -LiteralPath $backupKey)) { New-Item -Path $backupKey -Force | Out-Null }
  foreach ($name in $targets) {
    $backupReg = Get-Item -LiteralPath $backupKey
    $reg = Get-Item -LiteralPath $shellKey
    $value = Read-OverlayValue $shellKey $name
    if ((Test-ShangHaoOverlay $value) -and $backupReg.GetValue('Saved', 0) -eq 1 -and
        $null -ne $backupReg.GetValue("Exists$name", $null)) { continue }
    $exists = $null -ne $value -and -not (Test-ShangHaoOverlay $value)
    if ($exists) {
      $kind = [string]$reg.GetValueKind($name)
      if ($kind -notin @('String','ExpandString')) { throw 'icon_overlay_unsupported_value_type' }
      New-ItemProperty -LiteralPath $backupKey -Name "Value$name" -PropertyType String -Value ([string]$value) -Force | Out-Null
      New-ItemProperty -LiteralPath $backupKey -Name "Kind$name" -PropertyType String -Value $kind -Force | Out-Null
    }
    New-ItemProperty -LiteralPath $backupKey -Name "Exists$name" -PropertyType DWord -Value ([int]$exists) -Force | Out-Null
  }
  New-ItemProperty -LiteralPath $backupKey -Name 'Saved' -PropertyType DWord -Value 1 -Force | Out-Null
  foreach ($name in $targets) {
    New-ItemProperty -LiteralPath $shellKey -Name $name -PropertyType String -Value $blank -Force | Out-Null
    if ((Read-OverlayValue $shellKey $name) -ne $blank) { throw 'icon_overlay_write_failed' }
  }
}
${WITH_ICON_LOCK}
`;

export const RESTORE_SCRIPT = String.raw`
${ICON_OVERLAY_CONTEXT}
function Invoke-IconChange {
  $backupReg = if (Test-Path -LiteralPath $backupKey) { Get-Item -LiteralPath $backupKey }
  $hasBackup = $null -ne $backupReg -and $backupReg.GetValue('Saved', 0) -eq 1
  foreach ($name in @('29','77')) {
    if (-not (Test-ShangHaoOverlay (Read-OverlayValue $shellKey $name))) { continue }
    if (-not $hasBackup) { throw 'icon_overlay_backup_missing' }
    $value = $backupReg.GetValue("Value$name", '')
    if ($backupReg.GetValue("Exists$name", 0) -eq 1 -and -not (Test-WinGlowOverlay $value)) {
      $kind = $backupReg.GetValue("Kind$name", 'String')
      if ($kind -notin @('String','ExpandString')) { $kind = 'String' }
      New-ItemProperty -LiteralPath $shellKey -Name $name -PropertyType $kind -Value ([string]$value) -Force | Out-Null
    } else {
      Remove-ItemProperty -LiteralPath $shellKey -Name $name
    }
    foreach ($prefix in @('Exists','Value','Kind')) {
      Remove-ItemProperty -LiteralPath $backupKey -Name ($prefix + $name) -ErrorAction SilentlyContinue
    }
  }
  if ($hasBackup -and $null -eq $backupReg.GetValue('Exists29', $null) -and
      $null -eq $backupReg.GetValue('Exists77', $null)) {
    Remove-ItemProperty -LiteralPath $backupKey -Name 'Saved'
  }
}
${WITH_ICON_LOCK}
`;
