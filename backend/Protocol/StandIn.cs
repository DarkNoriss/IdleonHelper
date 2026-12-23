using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using IdleonHelperBackend.Utils;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// The stand-in program of `--check-restart`: this exe again, with a hidden
/// window under a random title of its own, so it takes no focus, is never
/// mistaken for the game, and the real game is never found in its place. It
/// writes a line for each size its window gets. It is in a Windows job that
/// ends with the check, whichever way the check ends.
/// </summary>
internal sealed class StandIn : IDisposable
{
  public const string Switch = "--stand-in";
  public const string Minimized = "--minimized";
  private const string Ready = "ready";

  public const int Width = 960;
  public const int Height = 572;

  private readonly Job _job = new();
  private readonly BlockingCollection<string> _lines = [];

  public GameProgram Program { get; }
  public Process Process { get; }

  public StandIn(params string[] options)
  {
    Program = new GameProgram(
      $"IdleonHelper stand-in {Guid.NewGuid():N}", Path.GetFileName(Environment.ProcessPath!), []);
    var start = new ProcessStartInfo(Environment.ProcessPath!, [Switch, Program.WindowTitle, .. options])
    {
      UseShellExecute = false,
      CreateNoWindow = true,
      RedirectStandardInput = true,
      RedirectStandardOutput = true,
    };
    Process = Process.Start(start)!;
    try
    {
      _job.Add(Process);
      Process.OutputDataReceived += (_, e) =>
      {
        if (e.Data != null) _lines.Add(e.Data);
      };
      Process.BeginOutputReadLine();
      // It opens nothing before this line, so it is in the job by then.
      Process.StandardInput.WriteLine("go");
      // A minimized window writes its size while it opens.
      while (NextLine() != Ready) { }
    }
    catch
    {
      Dispose();
      throw;
    }
  }

  public string NextLine() =>
    _lines.TryTake(out var line, TimeSpan.FromSeconds(20)) ? line : throw new Exception("the stand-in said nothing");

  public void Dispose()
  {
    _job.Dispose();
    Process.WaitForExit(TimeSpan.FromSeconds(20));
  }

  #region The stand-in's own process

  private static readonly WindowProcedure Procedure = OnMessage;

  /// <summary>The stand-in's main: waits for the check's go, then lives until it is ended.</summary>
  public static int Run(string title, bool minimized)
  {
    if (Console.In.ReadLine() == null) return 1;

    var windowClass = new WindowClass
    {
      Size = (uint)Marshal.SizeOf<WindowClass>(),
      Procedure = Marshal.GetFunctionPointerForDelegate(Procedure),
      ClassName = "IdleonHelperStandIn",
    };
    if (RegisterClassEx(ref windowClass) == 0) throw new Win32Exception();
    var style = WsOverlappedWindow | (minimized ? WsMinimize : 0);
    if (CreateWindowEx(
          WsExNoActivate, windowClass.ClassName, title, style, 0, 0, Width, Height,
          IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == IntPtr.Zero)
      throw new Win32Exception();

    Console.WriteLine(Ready);
    while (GetMessage(out var message, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref message);
    return 0;
  }

  private static IntPtr OnMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam)
  {
    if (message == WmSize && GetWindowRect(hwnd, out var r))
      Console.WriteLine($"{r.Right - r.Left}x{r.Bottom - r.Top}");
    return DefWindowProc(hwnd, message, wParam, lParam);
  }

  private const uint WmSize = 0x0005;
  private const uint WsOverlappedWindow = 0x00CF0000;
  private const uint WsMinimize = 0x20000000;
  private const uint WsExNoActivate = 0x08000000;

  private delegate IntPtr WindowProcedure(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct WindowClass
  {
    public uint Size;
    public uint Style;
    public IntPtr Procedure;
    public int ClassExtra;
    public int WindowExtra;
    public IntPtr Instance;
    public IntPtr Icon;
    public IntPtr Cursor;
    public IntPtr Background;
    public string? MenuName;
    public string ClassName;
    public IntPtr SmallIcon;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct Message
  {
    public IntPtr Window;
    public uint Id;
    public IntPtr WParam;
    public IntPtr LParam;
    public uint Time;
    public int X;
    public int Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct Rect
  {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern ushort RegisterClassEx(ref WindowClass windowClass);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern IntPtr CreateWindowEx(
    uint exStyle, string className, string title, uint style, int x, int y, int width, int height,
    IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr DefWindowProc(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetMessage(out Message message, IntPtr hwnd, uint min, uint max);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr DispatchMessage(ref Message message);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);

  #endregion

  /// <summary>A Windows job whose processes, and theirs, end when it is closed or its owner ends.</summary>
  private sealed class Job : IDisposable
  {
    private const int ExtendedLimitInformation = 9;
    private const uint KillOnJobClose = 0x2000;

    private IntPtr _handle;

    public Job()
    {
      _handle = CreateJobObject(IntPtr.Zero, null);
      if (_handle == IntPtr.Zero) throw new Win32Exception();
      var limits = new ExtendedLimits { Flags = KillOnJobClose };
      if (!SetInformationJobObject(_handle, ExtendedLimitInformation, ref limits, (uint)Marshal.SizeOf<ExtendedLimits>()))
        throw new Win32Exception();
    }

    public void Add(Process process)
    {
      if (!AssignProcessToJobObject(_handle, process.Handle)) throw new Win32Exception();
    }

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

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
  }
}
