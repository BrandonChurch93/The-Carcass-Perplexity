param(
  [Parameter(Mandatory=$true)][int]$OwnerPid,
  [Parameter(Mandatory=$true)][string]$OrderSha,
  [Parameter(Mandatory=$true)][string]$Film,
  [Parameter(Mandatory=$true)][string]$Work,
  [Parameter(Mandatory=$true)][string]$Report
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = 'C:\Users\Brandon\Desktop\The-Carcass-4K'
$opened = @{}
$subject = 'CURE: Read-only comparison of the two preserved captures'

try {
  if ($OrderSha -cnotmatch '^[0-9a-f]{40}$' -or
      [IO.Path]::GetFullPath($Film) -ine "$root\The-Carcass-Perplexity" -or
      [IO.Path]::GetFullPath($Work) -ine "$root\work" -or
      [IO.Path]::GetFullPath($Report) -ine "$root\The-Carcass-Report") { throw 'root mismatch' }

  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class CompareNative {
  [StructLayout(LayoutKind.Sequential)]
  public struct Info {
    public uint Attributes, C1, C2, A1, A2, W1, W2, Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
  }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr sa,
    uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  static extern uint GetFinalPathNameByHandleW(SafeFileHandle handle, StringBuilder path, uint size, uint flags);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Info info);
  public static SafeFileHandle Open(string path, bool directory) {
    // Open the named entry, not its reparse target. Omitting FILE_SHARE_DELETE pins the directory
    // name. The journal and probe-mode file additionally omit FILE_SHARE_WRITE.
    SafeFileHandle h = CreateFileW(path, directory ? 0x80U : 0x80000000U, directory ? 3U : 1U, IntPtr.Zero,
      3, 0x02200000U, IntPtr.Zero);
    if (h.IsInvalid) throw new Win32Exception();
    try { Check(h, path, directory); return h; } catch { h.Dispose(); throw; }
  }
  public static void Check(SafeFileHandle h, string path, bool directory) {
    Info i;
    if (!GetFileInformationByHandle(h, out i)) throw new Win32Exception();
    if ((i.Attributes & 0x400) != 0 || ((i.Attributes & 0x10) != 0) != directory ||
        (!directory && i.Links != 1))
      throw new InvalidOperationException("not a plain unique entry");
    StringBuilder actual = new StringBuilder(4096);
    uint got = GetFinalPathNameByHandleW(h, actual, (uint)actual.Capacity, 0);
    if (got == 0 || got >= actual.Capacity) throw new Win32Exception();
    if (!String.Equals(actual.ToString().TrimEnd('\\'), ("\\\\?\\" + path).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
      throw new InvalidOperationException("resolved native path differs");
  }
}
'@

  function Open-FolderChain([string]$Name) {
    $parent = [IO.Path]::GetDirectoryName($Name)
    if ($parent -and $parent -ne $Name) { Open-FolderChain $parent }
    if (-not $opened.ContainsKey($Name)) { $opened[$Name] = @([CompareNative]::Open($Name, $true), $true) }
  }
  foreach ($dir in @($Film, "$Film\.git", $Work, "$Work\logs", "$Work\capture-vulkan\chunks",
      "$Work\capture-vulkan-2\chunks", $Report, "$Report\.git", "$Report\handoff\reports\windows-rtx5080")) {
    Open-FolderChain ([IO.Path]::GetFullPath($dir))
  }
  foreach ($file in @("$Work\JOURNAL.md", "$Work\powershell-way.txt")) {
    $p = [IO.Path]::GetFullPath($file)
    $opened[$p] = @([CompareNative]::Open($p, $false), $false)
  }
  $journal = [IO.Path]::GetFullPath("$Work\JOURNAL.md")
  $length = [IO.FileInfo]::new($journal).Length
  if ($length -le 0 -or $length -gt 4194304) { throw 'journal length outside receipt bound' }
  $lines = [IO.File]::ReadAllLines($journal)
  $receipt = '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d [+-]\d{4} order ' + $OrderSha + ' brought in: ' +
    [regex]::Escape($subject) + '$'
  if (-not $lines.Length -or @($lines -cmatch $receipt).Count -ne 1) {
    throw 'missing or duplicate exact checkout journal receipt'
  }
  function Confirm-Idle {
    foreach ($entry in $opened.GetEnumerator()) { [CompareNative]::Check($entry.Value[0], $entry.Key, $entry.Value[1]) }
    $all = @(Get-CimInstance Win32_Process -OperationTimeoutSec 15)
    if (-not $all.Count) { throw 'empty process inventory' }
    $byPid = @{}
    foreach ($p in $all) { $byPid[[int]$p.ProcessId] = $p }
    $ours = @{}
    $ours[[int]$PID] = $true
    $cursor = $OwnerPid
    if (-not $byPid.ContainsKey($cursor)) { throw 'comparison owner process absent from census' }
    while ($cursor -gt 0 -and $byPid.ContainsKey($cursor) -and -not $ours.ContainsKey($cursor)) {
      $ours[$cursor] = $true
      $parentPid = [int]$byPid[$cursor].ParentProcessId
      if (-not $byPid.ContainsKey($parentPid) -or $byPid[$parentPid].CreationDate -gt $byPid[$cursor].CreationDate) { break }
      $cursor = $parentPid
    }
    foreach ($p in $all) {
      if ($ours.ContainsKey([int]$p.ProcessId)) { continue }
      $name = [string]$p.Name
      $cmd = [string]$p.CommandLine
      if ($name -match '^(node|nodejs|ffmpeg|ffprobe|git|git-remote-https?|git-credential.*|git-upload-pack|git-receive-pack|npm|npx|pnpm|yarn|msiexec|winget)\.exe$' -or
          ($name -match '^(bash|sh|pwsh|powershell|cmd|taskkill)\.exe$' -and
            (-not $cmd -or $cmd -match '(?i)the-carcass|carcass_|desktop-(gate|capture|finish|pc)|npm\s+ci|local-render-report')) -or
          ($name -match '^chrome\.exe$' -and $cmd -match '(?i)remote-debugging-(port|pipe)|the-carcass')) {
        throw 'another relevant or uninspectable process is present'
      }
    }
  }
  Confirm-Idle
  [Console]::WriteLine('NATIVE: HELD')
  [Console]::Out.Flush()
  while ($null -ne ($request = [Console]::ReadLine())) {
    if ($request -ceq 'close') { break }
    switch -CaseSensitive ($request) {
      'check' {}
      'attempt' { Open-FolderChain ([IO.Path]::GetFullPath("$Work\compare-captures-1-attempt-$OrderSha")) }
      'scratch' { Open-FolderChain ([IO.Path]::GetFullPath("$Work\compare-captures-1-scratch\report")) }
      default { throw 'unknown guard request' }
    }
    Confirm-Idle
    [Console]::WriteLine('NATIVE: HELD')
    [Console]::Out.Flush()
  }
} catch {
  [Console]::WriteLine('NATIVE: REFUSED')
  [Console]::Out.Flush()
  exit 1
} finally {
  foreach ($entry in $opened.GetEnumerator()) { $entry.Value[0].Dispose() }
}
