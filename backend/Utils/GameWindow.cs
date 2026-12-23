using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// The program the backend works on: its window's title, its exe, and what
/// Steam is asked in order to start it. One value, handed to the code that
/// looks for the window; the checks hand in their stand-in's.
/// </summary>
internal sealed record GameProgram(string WindowTitle, string Executable, IReadOnlyList<string> SteamArguments)
{
  /// <summary>The real game. Only a backend with the live switch may use it.</summary>
  public static readonly GameProgram Idleon =
    new("Legends Of Idleon", "LegendsOfIdleon.exe", ["-applaunch", "1476970"]);
}

/// <summary>One start of a program: a process id alone is given out again later.</summary>
internal sealed record GameProcess(int Id, DateTimeOffset StartedAt)
{
  public static GameProcess Of(int id)
  {
    try
    {
      using var process = Process.GetProcessById(id);
      return new GameProcess(id, process.StartTime);
    }
    catch (Exception ex) when (ex is ArgumentException or InvalidOperationException)
    {
      throw new GameWindowNotFoundException($"The Game window's process {id} is gone");
    }
  }
}

/// <summary>
/// The one window of a GameProgram: the title must be its title and the exe of
/// the process that owns it must be its exe, since any program can show the
/// same title. Nothing here sends input.
/// </summary>
internal sealed class GameWindow(GameProgram program)
{
  /// <summary>How much larger Resize makes the window: the size that brought a black window's picture (#458).</summary>
  private const int ResizeWidth = 40;
  private const int ResizeHeight = 48;

  private IntPtr _cached = IntPtr.Zero;

  public IntPtr Handle()
  {
    var cached = _cached;
    if (cached != IntPtr.Zero && IsOurs(cached)) return cached;

    var hwnd = IntPtr.Zero;
    while ((hwnd = FindWindowEx(IntPtr.Zero, hwnd, null, program.WindowTitle)) != IntPtr.Zero)
    {
      if (IsOurs(hwnd)) return _cached = hwnd;
    }
    throw new GameWindowNotFoundException($"Window '{program.WindowTitle}' not found");
  }

  public static int ProcessId(IntPtr hwnd)
  {
    GetWindowThreadProcessId(hwnd, out var id);
    return (int)id;
  }

  /// <summary>
  /// Makes the window a little larger for `hold`, then puts it back to its
  /// size, also when cancelled in between. It is the last try to wake a Frozen
  /// game, and brings the picture of a new window that paints only black.
  /// </summary>
  public async Task Resize(TimeSpan hold, CancellationToken ct)
  {
    ct.ThrowIfCancellationRequested();
    var hwnd = Handle();
    if (IsIconic(hwnd)) throw new InvalidOperationException("The Game window is minimized; it is not resized");
    var before = Bounds(hwnd);
    try
    {
      Move(hwnd, before.Left, before.Top, before.Width + ResizeWidth, before.Height + ResizeHeight);
      await Task.Delay(hold, ct);
    }
    finally
    {
      Move(hwnd, before.Left, before.Top, before.Width, before.Height);
    }
    var after = Bounds(hwnd);
    if ((after.Width, after.Height) != (before.Width, before.Height))
      throw new InvalidOperationException(
        $"The Game window stayed at {after.Width}x{after.Height}, not {before.Width}x{before.Height}");
  }

  private bool IsOurs(IntPtr hwnd)
  {
    var process = OpenProcess(ProcessQueryLimitedInformation, false, (uint)ProcessId(hwnd));
    if (process == IntPtr.Zero) return false;
    try
    {
      var path = new StringBuilder(1024);
      var length = (uint)path.Capacity;
      return QueryFullProcessImageName(process, 0, path, ref length) &&
             string.Equals(Path.GetFileName(path.ToString()), program.Executable, StringComparison.OrdinalIgnoreCase);
    }
    finally
    {
      CloseHandle(process);
    }
  }

  private static (int Left, int Top, int Width, int Height) Bounds(IntPtr hwnd) =>
    GetWindowRect(hwnd, out var r)
      ? (r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top)
      : throw new Win32Exception();

  private static void Move(IntPtr hwnd, int x, int y, int width, int height)
  {
    if (!MoveWindow(hwnd, x, y, width, height, true)) throw new Win32Exception();
  }

  #region P/Invoke

  private const uint ProcessQueryLimitedInformation = 0x1000;

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string? className, string title);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);

  [DllImport("user32.dll")]
  private static extern bool IsIconic(IntPtr hwnd);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool MoveWindow(IntPtr hwnd, int x, int y, int width, int height, bool repaint);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr OpenProcess(uint access, bool inherit, uint processId);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref uint length);

  [DllImport("kernel32.dll")]
  private static extern bool CloseHandle(IntPtr handle);

  [StructLayout(LayoutKind.Sequential)]
  private struct Rect
  {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  #endregion
}
