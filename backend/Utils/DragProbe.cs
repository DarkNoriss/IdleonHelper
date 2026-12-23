using System.Runtime.InteropServices;
using System.Text;

namespace IdleonHelperBackend.Utils;

/// <summary>Experiment #292: when each drag message was posted, and when the game's main thread was busy.</summary>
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

  /// <summary>
  /// Samples how much CPU the game's busiest renderer thread used, about every
  /// 2 ms. Frames alternate work and waiting; one long frame is one long
  /// stretch of work.
  /// </summary>
  private static void Ping(IntPtr hwnd)
  {
    var timer = CreateWaitableTimerExW(IntPtr.Zero, null, 2, 0x1F0003);
    long due = -20000;
    var renderer = System.Diagnostics.Process.GetProcessesByName("LegendsOfIdleon")
      .OrderByDescending(p => p.TotalProcessorTime).First();
    var id = renderer.Threads.Cast<System.Diagnostics.ProcessThread>()
      .OrderByDescending(t => t.TotalProcessorTime).First().Id;
    var thread = OpenThread(0x0800, false, (uint)id);
    var samples = new StringBuilder();
    var n = 0;
    while (true)
    {
      lock (Gate)
      {
        if (Environment.TickCount64 - _last > 2000)
        {
          _running = false;
          if (n > 0) File.AppendAllText(File_, samples.ToString());
          CloseHandle(thread);
          CloseHandle(timer);
          return;
        }
      }
      QueryThreadCycleTime(thread, out var cycles);
      samples.Append($"cy {Now:F2} {cycles}\n");
      if (++n % 500 == 0) { lock (Gate) File.AppendAllText(File_, samples.ToString()); samples.Clear(); }
      SetWaitableTimer(timer, ref due, 0, IntPtr.Zero, IntPtr.Zero, false);
      WaitForSingleObject(timer, 100);
    }
  }

  [DllImport("kernel32.dll")]
  private static extern IntPtr OpenThread(uint access, bool inherit, uint id);

  [DllImport("kernel32.dll")]
  private static extern bool QueryThreadCycleTime(IntPtr thread, out ulong cycles);

  [DllImport("kernel32.dll")]
  private static extern bool CloseHandle(IntPtr handle);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  private static extern IntPtr CreateWaitableTimerExW(IntPtr attributes, string? name, uint flags, uint access);

  [DllImport("kernel32.dll")]
  private static extern bool SetWaitableTimer(IntPtr timer, ref long due, int period, IntPtr done, IntPtr arg, bool resume);

  [DllImport("kernel32.dll")]
  private static extern uint WaitForSingleObject(IntPtr handle, uint ms);
}
