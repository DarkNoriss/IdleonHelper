using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// A Windows job whose processes, and theirs, end when it is closed or its
/// owner ends. `mayLeave` lets a process start one outside it, as Bun's own
/// job for its child processes does.
/// </summary>
internal sealed class StandInJob : IDisposable
{
  private const int ExtendedLimitInformation = 9;
  private const uint BreakawayOk = 0x0800;
  private const uint KillOnJobClose = 0x2000;

  private IntPtr _handle;

  public StandInJob(bool mayLeave = false)
  {
    _handle = CreateJobObject(IntPtr.Zero, null);
    if (_handle == IntPtr.Zero) throw new Win32Exception();
    var limits = new ExtendedLimits { Flags = KillOnJobClose | (mayLeave ? BreakawayOk : 0) };
    if (!SetInformationJobObject(_handle, ExtendedLimitInformation, ref limits, (uint)Marshal.SizeOf<ExtendedLimits>()))
      throw new Win32Exception();
  }

  public void Add(Process process)
  {
    if (!AssignProcessToJobObject(_handle, process.Handle)) throw new Win32Exception();
  }

  /// <summary>Whether the process is in this job. None is once the job is closed.</summary>
  public bool Holds(SafeProcessHandle process) =>
    _handle != IntPtr.Zero && IsProcessInJob(process, _handle, out var isIn) && isIn;

  public void Dispose()
  {
    if (_handle == IntPtr.Zero) return;
    CloseHandle(_handle);
    _handle = IntPtr.Zero;
  }

  /// <summary>JOBOBJECT_EXTENDED_LIMIT_INFORMATION, 64-bit; only the flags are used.</summary>
  [StructLayout(LayoutKind.Explicit, Size = 144)]
  private struct ExtendedLimits
  {
    [FieldOffset(16)] public uint Flags;
  }

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern IntPtr CreateJobObject(IntPtr attributes, string? name);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool SetInformationJobObject(IntPtr job, int kind, ref ExtendedLimits limits, uint length);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool IsProcessInJob(SafeProcessHandle process, IntPtr job, out bool isIn);

  [DllImport("kernel32.dll")]
  private static extern bool CloseHandle(IntPtr handle);
}
