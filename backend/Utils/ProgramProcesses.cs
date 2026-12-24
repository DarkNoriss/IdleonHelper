using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace IdleonHelperBackend.Utils;

/// <summary>A running process of the program, and the process that started it.</summary>
internal readonly record struct ProgramProcess(int Id, int ParentId);

/// <summary>
/// The running processes of one program, by its exe, and the only way to end
/// one. `only` narrows them further: a check hands in one that accepts nothing
/// but its own stand-ins, so it can neither see nor end any other process.
/// </summary>
internal sealed class ProgramProcesses(string executable, Func<SafeProcessHandle, bool>? only = null)
{
  public IReadOnlyList<ProgramProcess> All()
  {
    using var snapshot = CreateToolhelp32Snapshot(SnapshotProcesses, 0);
    if (snapshot.IsInvalid) throw new Win32Exception();
    var found = new List<ProgramProcess>();
    var entry = new ProcessEntry { Size = (uint)Marshal.SizeOf<ProcessEntry>() };
    for (var more = Process32First(snapshot, ref entry); more; more = Process32Next(snapshot, ref entry))
    {
      // An ended process stays listed, without threads, while anybody holds a handle to it.
      if (entry.Threads == 0 || !Same(entry.Executable, executable)) continue;
      if (only != null && !Accepts((int)entry.Id)) continue;
      found.Add(new ProgramProcess((int)entry.Id, (int)entry.ParentId));
    }
    return found;
  }

  /// <summary>
  /// The processes this one started that still run. The caller holds a handle
  /// to the parent, so its id is not given out again meanwhile.
  /// </summary>
  public IReadOnlyList<ProgramProcess> ChildrenOf(int parentId) => [.. All().Where(p => p.ParentId == parentId)];

  /// <summary>
  /// The process, held with the rights to wait for it and to end it. Null when
  /// it is gone or is not one of the program's.
  /// </summary>
  /// <exception cref="UnauthorizedAccessException">This process may not end it.</exception>
  public HeldProcess? Hold(int id)
  {
    var handle = OpenProcess(Terminate | Synchronize | QueryLimitedInformation, false, (uint)id);
    if (handle.IsInvalid)
    {
      var error = Marshal.GetLastPInvokeError();
      handle.Dispose();
      if (error == ErrorAccessDenied) throw new UnauthorizedAccessException($"No rights to end process {id}");
      return null;
    }
    if (Same(ExecutableOf(handle), executable) && (only == null || only(handle))) return new HeldProcess(id, handle);
    handle.Dispose();
    return null;
  }

  /// <summary>Whether the process with this id runs that exe.</summary>
  public static bool Runs(int id, string executable)
  {
    using var handle = OpenProcess(QueryLimitedInformation, false, (uint)id);
    return !handle.IsInvalid && Same(ExecutableOf(handle), executable);
  }

  private bool Accepts(int id)
  {
    using var handle = OpenProcess(QueryLimitedInformation, false, (uint)id);
    return !handle.IsInvalid && only!(handle);
  }

  private static bool Same(string? name, string executable) =>
    string.Equals(name, executable, StringComparison.OrdinalIgnoreCase);

  private static string? ExecutableOf(SafeProcessHandle process)
  {
    var path = new StringBuilder(1024);
    var length = (uint)path.Capacity;
    return QueryFullProcessImageName(process, 0, path, ref length) ? Path.GetFileName(path.ToString()) : null;
  }

  #region P/Invoke

  private const uint SnapshotProcesses = 0x2;
  private const uint Terminate = 0x0001;
  private const uint QueryLimitedInformation = 0x1000;
  private const uint Synchronize = 0x00100000;
  private const int ErrorAccessDenied = 5;

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct ProcessEntry
  {
    public uint Size;
    public uint Usage;
    public uint Id;
    public UIntPtr DefaultHeap;
    public uint Module;
    public uint Threads;
    public uint ParentId;
    public int Priority;
    public uint Flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Executable;
  }

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern SafeFileHandle CreateToolhelp32Snapshot(uint flags, uint processId);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "Process32FirstW")]
  private static extern bool Process32First(SafeFileHandle snapshot, ref ProcessEntry entry);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "Process32NextW")]
  private static extern bool Process32Next(SafeFileHandle snapshot, ref ProcessEntry entry);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern SafeProcessHandle OpenProcess(uint access, bool inherit, uint processId);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern bool QueryFullProcessImageName(
    SafeProcessHandle process, uint flags, StringBuilder path, ref uint length);

  #endregion
}

/// <summary>One process, held open: until this is disposed its id means no other process.</summary>
internal sealed class HeldProcess(int id, SafeProcessHandle handle) : IDisposable
{
  public int Id { get; } = id;

  public bool HasEnded => WaitForSingleObject(handle, 0) == 0;

  /// <summary>Ends it at once. One that is ending already is fine; the caller waits for HasEnded.</summary>
  public void End() => TerminateProcess(handle, 1);

  public void Dispose() => handle.Dispose();

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern uint WaitForSingleObject(SafeProcessHandle handle, uint milliseconds);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool TerminateProcess(SafeProcessHandle process, uint exitCode);
}
