using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// Starts a program that outlives the app and this backend. Bun puts its child
/// processes in a Windows job that ends with it, so the new one leaves the job.
/// It gets none of our handles either: with the backend's stdout the app would
/// wait for the game to end. .NET's own Process.Start can do neither.
/// </summary>
internal static class DetachedProcess
{
  public static Process Start(string executable, IReadOnlyList<string> arguments)
  {
    var line = new StringBuilder(string.Join(" ", arguments.Prepend(executable).Select(Quote)));
    var startup = new StartupInfo { Size = Marshal.SizeOf<StartupInfo>() };
    var folder = Path.GetDirectoryName(executable);
    // A job may forbid leaving it; then the program starts inside.
    if (!CreateProcess(executable, line, 0, 0, false, NoConsole | LeaveJob, 0, folder, ref startup, out var started) &&
        (Marshal.GetLastPInvokeError() != ErrorAccessDenied ||
         !CreateProcess(executable, line, 0, 0, false, NoConsole, 0, folder, ref startup, out started)))
      throw new Win32Exception();
    try
    {
      return Process.GetProcessById(started.ProcessId);
    }
    finally
    {
      CloseHandle(started.Thread);
      CloseHandle(started.Process);
    }
  }

  private static string Quote(string argument) =>
    argument.Contains('"') || argument.EndsWith('\\')
      ? throw new ArgumentException($"Not a plain argument: {argument}")
      : $"\"{argument}\"";

  private const uint NoConsole = 0x08000000;
  private const uint LeaveJob = 0x01000000;
  private const int ErrorAccessDenied = 5;

  [StructLayout(LayoutKind.Sequential)]
  private struct StartupInfo
  {
    public int Size;
    public IntPtr Reserved;
    public IntPtr Desktop;
    public IntPtr Title;
    public int X;
    public int Y;
    public int Width;
    public int Height;
    public int CharactersWide;
    public int CharactersHigh;
    public int Fill;
    public int Flags;
    public short ShowWindow;
    public short Reserved2;
    public IntPtr Reserved3;
    public IntPtr Input;
    public IntPtr Output;
    public IntPtr Error;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct Started
  {
    public IntPtr Process;
    public IntPtr Thread;
    public int ProcessId;
    public int ThreadId;
  }

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "CreateProcessW")]
  private static extern bool CreateProcess(
    string application, StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes,
    bool inheritHandles, uint flags, IntPtr environment, string? folder, ref StartupInfo startup, out Started started);

  [DllImport("kernel32.dll")]
  private static extern bool CloseHandle(IntPtr handle);
}
