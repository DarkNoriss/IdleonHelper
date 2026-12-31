using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using IdleonHelperBackend.Utils;
using Microsoft.Win32.SafeHandles;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// The stand-in program of `--check-restart`: this exe again, with a hidden
/// window under a random title of its own, so it takes no focus, is never
/// mistaken for the game, and the real game is never found in its place. It
/// writes a line for each size its window gets and each time it is asked to
/// close. It is in a Windows job that ends with the check, whichever way the
/// check ends, and `Processes` sees only what is in that job.
/// </summary>
internal sealed class StandIn : IDisposable
{
  public const string Switch = "--stand-in";
  public const string Minimized = "--minimized";

  /// <summary>It has a child process, which ends with it.</summary>
  public const string Child = "--child";

  /// <summary>It has a child process, which has to be ended by itself.</summary>
  public const string ChildThatStays = "--child-that-stays";

  /// <summary>Asked to close, it loses its window and stays, as the Frozen game did (#458).</summary>
  public const string StaysOn = "--stays-on";

  /// <summary>Its window opens maximized, though never larger than MaximizedWidth x MaximizedHeight.</summary>
  public const string Maximized = "--maximized";
  public const int MaximizedWidth = 1100;
  public const int MaximizedHeight = 700;

  /// <summary>Its window takes no size smaller than MaximizedWidth x MaximizedHeight.</summary>
  public const string StaysLarge = "--stays-large";

  /// <summary>Asked to close, it does nothing.</summary>
  public const string Ignores = "--ignores";

  /// <summary>Asked to close, it waits for LetClose first.</summary>
  public const string Waits = "--waits";

  /// <summary>It lets nobody end it, like a game that runs as administrator.</summary>
  public const string Guarded = "--guarded";

  /// <summary>The line for each time it is asked to close.</summary>
  public const string Asked = "asked";
  private const string Pong = "pong";
  private const string Ready = "ready";

  public const int Width = 960;
  public const int Height = 572;

  private readonly StandInJob _job = new();
  private readonly BlockingCollection<string> _lines = [];

  public GameProgram Program { get; }
  public Process Process { get; }
  public ProgramProcesses Processes { get; }

  public StandIn(params string[] options)
  {
    Program = NewProgram();
    Processes = new ProgramProcesses(Program.Executable, Holds);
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

  /// <summary>A program that only this exe under this title is.</summary>
  public static GameProgram NewProgram() =>
    new($"IdleonHelper stand-in {Guid.NewGuid():N}", Path.GetFileName(Environment.ProcessPath!), []);

  /// <summary>Whether the process is this stand-in or its child.</summary>
  public bool Holds(SafeProcessHandle process) => _job.Holds(process);

  /// <summary>Lets one that waits close.</summary>
  public void LetClose() => Process.StandardInput.WriteLine("go");

  /// <summary>Throws when anything asked it to close: a question asked before this one would be answered first.</summary>
  public void ExpectNotAsked()
  {
    PostMessage(new GameWindow(Program).Handle(), WmPing, IntPtr.Zero, IntPtr.Zero);
    var line = NextLine();
    if (line != Pong) throw new Exception($"the stand-in was touched: {line}");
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

  private static string[] _options = [];

  /// <summary>Plays the part the arguments name; null when they name none.</summary>
  public static int? Run(string[] args) => args switch
  {
    [Switch, var title, .. var options] => RunWindow(title, options),
    [ChildSwitch, .. var options] => RunChild(options is [ChildThatStays]),
    [StandInSteam.Switch, var title] => StandInSteam.Run(title),
    [StandInApp.Switch] => StandInApp.Run(),
    _ => null,
  };

  private const string ChildSwitch = "--stand-in-child";

  /// <summary>Starts this exe with these arguments and a stdin of its own.</summary>
  public static Process StartSelf(params string[] arguments) =>
    Process.Start(new ProcessStartInfo(Environment.ProcessPath!, arguments)
    {
      UseShellExecute = false,
      CreateNoWindow = true,
      RedirectStandardInput = true,
    })!;

  /// <summary>The arguments of a process that stays until its job ends it.</summary>
  public static readonly string[] StayingChild = [ChildSwitch, ChildThatStays];

  /// <summary>The child's stdin ends with the process that started it.</summary>
  private static int RunChild(bool stays)
  {
    if (stays) Thread.Sleep(Timeout.Infinite);
    while (Console.In.ReadLine() != null) { }
    return 0;
  }

  /// <summary>The stand-in's main: waits for the check's go, then lives until it is closed or ended.</summary>
  private static int RunWindow(string title, string[] options)
  {
    if (Console.In.ReadLine() == null) return 1;
    _options = options;
    var minimized = options.Contains(Minimized);
    using var child =
      options.Contains(ChildThatStays) ? StartSelf(StayingChild)
      : options.Contains(Child) ? StartSelf(ChildSwitch)
      : null;
    if (options.Contains(Guarded)) Guard();

    var windowClass = new WindowClass
    {
      Size = (uint)Marshal.SizeOf<WindowClass>(),
      Procedure = Marshal.GetFunctionPointerForDelegate(Procedure),
      ClassName = "IdleonHelperStandIn",
    };
    if (RegisterClassEx(ref windowClass) == 0) throw new Win32Exception();
    var style = WsOverlappedWindow | (minimized ? WsMinimize : 0) | (options.Contains(Maximized) ? WsMaximize : 0);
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
    if (message == WmGetMinMaxInfo)
    {
      var limits = Marshal.PtrToStructure<MinMaxInfo>(lParam);
      var large = new Extent { X = MaximizedWidth, Y = MaximizedHeight };
      if (_options.Contains(Maximized)) limits.MaxSize = large;
      if (_options.Contains(StaysLarge)) limits.MinTrackSize = large;
      Marshal.StructureToPtr(limits, lParam, false);
      return IntPtr.Zero;
    }
    if (message == WmPing) Console.WriteLine(Pong);
    if (message == WmClose)
    {
      Console.WriteLine(Asked);
      if (_options.Contains(Ignores)) return IntPtr.Zero;
      if (_options.Contains(Waits)) Console.In.ReadLine();
    }
    if (message == WmDestroy && !_options.Contains(StaysOn)) PostQuitMessage(0);
    return DefWindowProc(hwnd, message, wParam, lParam);
  }

  /// <summary>From now on others may only wait for this process and ask what it is.</summary>
  private static void Guard()
  {
    var descriptor = new RawSecurityDescriptor("D:(A;;0x101000;;;WD)");
    var bytes = new byte[descriptor.BinaryLength];
    descriptor.GetBinaryForm(bytes, 0);
    using var self = Process.GetCurrentProcess();
    if (!SetKernelObjectSecurity(self.Handle, DaclSecurityInformation, bytes)) throw new Win32Exception();
  }

  private const uint DaclSecurityInformation = 4;
  private const uint WmDestroy = 0x0002;
  private const uint WmSize = 0x0005;
  private const uint WmClose = 0x0010;
  private const uint WmGetMinMaxInfo = 0x0024;
  private const uint WmPing = 0x8000;
  private const uint WsOverlappedWindow = 0x00CF0000;
  private const uint WsMinimize = 0x20000000;
  private const uint WsMaximize = 0x01000000;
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
  private struct Extent
  {
    public int X;
    public int Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct MinMaxInfo
  {
    public Extent Reserved;
    public Extent MaxSize;
    public Extent MaxPosition;
    public Extent MinTrackSize;
    public Extent MaxTrackSize;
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

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern void PostQuitMessage(int exitCode);

  [DllImport("advapi32.dll", SetLastError = true)]
  private static extern bool SetKernelObjectSecurity(IntPtr handle, uint kind, byte[] descriptor);

  #endregion
}
