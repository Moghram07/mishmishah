<#
  A memory cap on a running process, as a phone with little memory has: the
  process is put in a Windows job object whose limit is -MB of committed
  memory, so an allocation past it fails — as Safari's do on an iPhone when
  its drawing runs out of room. Used by perflab.mjs (MEMCAP_GPU, MEMCAP_WEB).

  usage: powershell -File memcap.ps1 -Pids 123,456 -MB 600
  The job lives as long as this script; it waits until -Stop exists.
#>
param([string]$Pids, [int]$MB = 600, [string]$Stop)
$ids = [int[]]($Pids -split "," | ForEach-Object { [int]$_.Trim() })
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Cap {
  [StructLayout(LayoutKind.Sequential)] struct BASIC { public long PerProcessUserTimeLimit; public long PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize; public UIntPtr MaximumWorkingSetSize; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass; public uint SchedulingClass; }
  [StructLayout(LayoutKind.Sequential)] struct IO { public ulong a, b, c, d, e, f; }
  [StructLayout(LayoutKind.Sequential)] struct EXT { public BASIC Basic; public IO Io; public UIntPtr ProcessMemoryLimit; public UIntPtr JobMemoryLimit; public UIntPtr PeakProcessMemoryUsed; public UIntPtr PeakJobMemoryUsed; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, ref EXT info, int size);
  [DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(IntPtr job, int cls, ref EXT info, int size, IntPtr ret);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  const uint JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x100;
  public static IntPtr Make(long bytes) {
    var job = CreateJobObject(IntPtr.Zero, null);
    var info = new EXT();
    info.Basic.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY;
    info.ProcessMemoryLimit = new UIntPtr((ulong)bytes);
    if (!SetInformationJobObject(job, 9, ref info, Marshal.SizeOf(typeof(EXT)))) throw new Exception("limit refused: " + Marshal.GetLastWin32Error());
    return job;
  }
  public static bool Add(IntPtr job, int pid) {
    var h = OpenProcess(0x1F0FFF, false, pid);
    return AssignProcessToJobObject(job, h);
  }
  public static long Peak(IntPtr job) {
    var info = new EXT();
    QueryInformationJobObject(job, 9, ref info, Marshal.SizeOf(typeof(EXT)), IntPtr.Zero);
    return (long)info.PeakProcessMemoryUsed.ToUInt64();
  }
}
"@
$job = [Cap]::Make([long]$MB * 1MB)
foreach ($id in $ids) { [Console]::Out.WriteLine("pid $id capped at $MB MB: " + [Cap]::Add($job, $id)) }
while (-not (Test-Path $Stop)) { Start-Sleep -Milliseconds 200 }
[Console]::Out.WriteLine("peak " + [int]([Cap]::Peak($job) / 1MB) + " MB")
