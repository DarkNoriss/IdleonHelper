using System.Runtime.InteropServices;
using System.Text;

namespace IdleonHelperBackend.Utils;

/// <summary>Experiment #292: when each drag message was posted, and how long the game's UI thread takes to answer WM_NULL.</summary>
internal sealed class DragProbe
{
  private static readonly string File_ = Path.Combine(AppContext.BaseDirectory, "drag-timing.log");
  private static readonly object Gate = new();
  private static long _last;
  private static bool _running;
  private readonly StringBuilder _line = new("drag");

  private static double Now => (DateTime.UtcNow - DateTime.UnixEpoch).TotalMilliseconds;

  public static DragProbe Begin(IntPtr hwnd)
  {
    lock (Gate)
    {
      _last = Environment.TickCount64;
      if (!_running)
      {
        _running = true;
        new Thread(() => Ping(hwnd)) { IsBackground = true }.Start();
      }
    }
    return new DragProbe();
  }

  public void Mark(string what) => _line.Append($" {what}={Now:F1}");

  public void End() => Write(_line.ToString());

  private static void Write(string line)
  {
    lock (Gate) File.AppendAllText(File_, line + "\n");
  }

  private static void Ping(IntPtr hwnd)
  {
    while (true)
    {
      lock (Gate)
      {
        if (Environment.TickCount64 - _last > 2000) { _running = false; return; }
      }
      var from = Now;
      SendMessageTimeout(hwnd, 0, IntPtr.Zero, IntPtr.Zero, 0, 2000, out _);
      var took = Now - from;
      if (took > 8) Write($"ui {from:F1} {took:F1}");
      Thread.Sleep(5);
    }
  }

  [DllImport("user32.dll")]
  private static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
}
