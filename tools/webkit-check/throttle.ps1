<#
  A slower CPU for WebKit, which (unlike Chrome) has no CPU throttling of its
  own: every process of the browser — its window, its web, GPU and network
  processes — suspended and resumed together in a fine duty cycle, so each
  gets a quarter of the time it would have (On 2 ms, Off 6 ms: 4x slower).
  The same idea Chrome's DevTools throttling uses, at a finer grain than the
  OS scheduler's own rate caps.

  This machine's CPU is hybrid (an i9-13900H: performance cores are logical
  processors 0-11, efficiency cores 12-19), and Windows moves short bursts of
  work onto the efficiency cores at low clocks: suspended and resumed, the
  page ran 2.5x slower inside each window it got. So every process is first
  pinned to the performance cores (-Mask) with Windows' power throttling
  (EcoQoS) off — for the plain run too (-Off 0: pinned, never suspended), so
  both are measured alike.

  usage: powershell -File throttle.ps1 -Pids 1,2,3 -On 2 -Off 6 -Stop <file> [-Mask 0xFFF]
  Runs until <file> exists; always resumes every process on the way out.
#>
param([string]$Pids, [double]$On = 2, [double]$Off = 7.3, [string]$Stop, [long]$Mask = 0xFFF)
$ids = [int[]]($Pids -split "," | ForEach-Object { [int]$_.Trim() })

Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
public static class Throttle {
  [DllImport("ntdll.dll")] static extern int NtSuspendProcess(IntPtr h);
  [DllImport("ntdll.dll")] static extern int NtResumeProcess(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint p);
  [DllImport("winmm.dll")] static extern uint timeEndPeriod(uint p);
  const int PROCESS_SUSPEND_RESUME = 0x0800;
  const int PROCESS_SET_INFORMATION = 0x0200;
  [StructLayout(LayoutKind.Sequential)] struct PowerThrottling { public uint Version; public uint ControlMask; public uint StateMask; }
  [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr h, int infoClass, ref PowerThrottling info, int size);
  /** Pinned to the given processors, and never power-throttled (EcoQoS off). */
  public static void Pin(int[] pids, long mask) {
    foreach (var pid in pids) {
      try { Process.GetProcessById(pid).ProcessorAffinity = new IntPtr(mask); } catch {}
      var h = OpenProcess(PROCESS_SET_INFORMATION, false, pid);
      var state = new PowerThrottling { Version = 1, ControlMask = 1, StateMask = 0 };
      SetProcessInformation(h, 4, ref state, Marshal.SizeOf(typeof(PowerThrottling)));
      CloseHandle(h);
    }
  }
  /* spun, never slept: a hidden process can be denied the 1 ms timer, and Sleep(1) then lasts 15.6 ms */
  static void Wait(double ms) {
    var t = Stopwatch.StartNew();
    while (t.Elapsed.TotalMilliseconds < ms) Thread.SpinWait(20);
  }
  public static long Run(int[] pids, double on, double off, string stop) {
    timeBeginPeriod(1);
    var hs = new IntPtr[pids.Length];
    for (int i = 0; i < pids.Length; i++) hs[i] = OpenProcess(PROCESS_SUSPEND_RESUME, false, pids[i]);
    long cycles = 0;
    try {
      while (off <= 0 && !System.IO.File.Exists(stop)) Thread.Sleep(50);
      while (off > 0 && !System.IO.File.Exists(stop)) {
        foreach (var h in hs) NtSuspendProcess(h);
        Wait(off);
        foreach (var h in hs) NtResumeProcess(h);
        Wait(on);
        cycles++;
      }
    } finally {
      foreach (var h in hs) { NtResumeProcess(h); CloseHandle(h); }
      timeEndPeriod(1);
    }
    return cycles;
  }
}
"@
[Throttle]::Pin($ids, $Mask)
# the throttler itself spins on an efficiency core (the last logical processor), at high priority
$me = [System.Diagnostics.Process]::GetCurrentProcess()
$me.ProcessorAffinity = [IntPtr]([long]1 -shl ([Environment]::ProcessorCount - 1))
$me.PriorityClass = "High"
[Throttle]::Pin(@($me.Id), [long]1 -shl ([Environment]::ProcessorCount - 1))
$n = [Throttle]::Run($ids, $On, $Off, $Stop)
"throttle stopped after $n cycles"
