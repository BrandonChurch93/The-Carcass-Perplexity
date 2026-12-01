param(
  [Parameter(Mandatory=$true)]
  [ValidateSet('Check','PackagedSeek')]
  [string]$Action,
  [ValidateSet('0.00','0.20','49.40','108.70','168.00')]
  [string]$Seconds
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$windows = Get-CimInstance Win32_OperatingSystem
$build = [int]$windows.BuildNumber
if ($windows.ProductType -ne 1 -or $build -lt 10240) { throw 'FINISH PLAYER HOLD: supported Windows desktop not proved.' }
if ($build -ge 22000) { $win='Windows 11'; $label='Media Player'; $package='Microsoft.ZuneMusic' }
else { $win='Windows 10'; $label='Movies & TV'; $package='Microsoft.ZuneVideo' }
$pkg = @(Get-AppxPackage -Name $package)
if ($pkg.Count -ne 1 -or $pkg[0].Name -cne $package -or -not $pkg[0].Version -or $pkg[0].Status -ne 'Ok') {
  throw "FINISH PLAYER HOLD: $label ($package) is missing or not installed for this Windows user."
}
$packageAppPrefix = $pkg[0].PackageFamilyName + [char]33

if ($Action -eq 'Check') {
  $startApps = @(Get-StartApps | Where-Object { $_.AppID.StartsWith($packageAppPrefix,[StringComparison]::OrdinalIgnoreCase) })
  if ($startApps.Count -eq 0) { throw "FINISH PLAYER HOLD: $label has no registered app entry." }
  $appPathKeys = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe'
  )
  $edgeCandidates = @(
    foreach ($key in $appPathKeys) { if (Test-Path -LiteralPath $key) { (Get-Item -LiteralPath $key).GetValue('') } }
    foreach ($folder in @(${env:ProgramFiles(x86)},$env:ProgramFiles)) {
      if ($folder) { Join-Path $folder 'Microsoft\Edge\Application\msedge.exe' }
    }
  )
  $edge = $null
  foreach ($candidate in $edgeCandidates) {
    if ($candidate -and [IO.Path]::IsPathRooted($candidate) -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
      $item = Get-Item -LiteralPath $candidate
      if ($item.Name -ieq 'msedge.exe' -and $item.VersionInfo.ProductName -ceq 'Microsoft Edge' -and $item.VersionInfo.ProductVersion) {
        $edge = $item
        break
      }
    }
  }
  if (-not $edge) { throw 'FINISH PLAYER HOLD: Microsoft Edge is missing or its executable/version cannot be proved.' }
  "FINISH PLAYER OS $win build=$build"
  "FINISH PLAYER $label package=$package version=$($pkg[0].Version)"
  "FINISH PLAYER Microsoft Edge version=$($edge.VersionInfo.ProductVersion) executable=$($edge.FullName)"
  return
}

# Do not infer seek success from a button click or a rounded progress label.
# The active packaged player's own session must report the requested position.
if (-not $Seconds) { throw "FINISH PLAYER HOLD: select a listed seek time for $label." }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$toTask = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Length -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})
if ($toTask.Count -ne 1) { throw "FINISH PLAYER HOLD: $label media-session bridge unavailable." }
function Await-Operation([object]$operation,[type]$resultType) {
  $task = $toTask[0].MakeGenericMethod($resultType).Invoke($null,@($operation))
  if (-not $task.Wait(5000)) { throw "FINISH PLAYER HOLD: $label media session timed out." }
  return $task.Result
}
$manager = Await-Operation ($managerType::RequestAsync()) $managerType
$sessions = @($manager.GetSessions() | Where-Object { $_.SourceAppUserModelId.StartsWith($packageAppPrefix,[StringComparison]::OrdinalIgnoreCase) })
if ($sessions.Count -ne 1) { throw "FINISH PLAYER HOLD: identify exactly one $label session, then report if it cannot be identified." }
$session = $sessions[0]
if ([string]$session.GetPlaybackInfo().PlaybackStatus -ne 'Paused' -and -not (Await-Operation ($session.TryPauseAsync()) ([bool]))) {
  throw "FINISH PLAYER HOLD: $label cannot pause its session."
}
$ticks = [long]([decimal]::Parse($Seconds,[Globalization.CultureInfo]::InvariantCulture) * 10000000)
if (-not (Await-Operation ($session.TryChangePlaybackPositionAsync($ticks)) ([bool]))) {
  throw "FINISH PLAYER HOLD: $label refused seek to $Seconds seconds."
}
for ($i=0; $i -lt 20; $i++) {
  $observed = $session.GetTimelineProperties().Position.Ticks
  if ([Math]::Abs($observed - $ticks) -le 166666 -and [string]$session.GetPlaybackInfo().PlaybackStatus -eq 'Paused') {
    "FINISH PLAYER $label paused seek requested=$Seconds seconds observedTicks=$observed"
    return
  }
  Start-Sleep -Milliseconds 100
}
throw "FINISH PLAYER HOLD: $label does not report a paused seek at $Seconds seconds."
