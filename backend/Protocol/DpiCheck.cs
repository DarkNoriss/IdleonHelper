using System.Runtime.InteropServices;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// `--check-dpi`: whether this process runs per-monitor DPI-aware (v2), as
/// app.manifest asks. Only then do window sizes, Frames and posted points mean
/// game pixels when the display is scaled. Needs no Game window.
/// </summary>
internal static class DpiCheck
{
  private static readonly IntPtr PerMonitorAwareV2 = -4;

  public static int Run()
  {
    var aware = AreDpiAwarenessContextsEqual(GetThreadDpiAwarenessContext(), PerMonitorAwareV2);
    Console.WriteLine(aware ? "ok   per-monitor DPI-aware (v2)" : "FAIL not per-monitor DPI-aware (v2)");
    return aware ? 0 : 1;
  }

  [DllImport("user32.dll")]
  private static extern IntPtr GetThreadDpiAwarenessContext();

  [DllImport("user32.dll")]
  private static extern bool AreDpiAwarenessContextsEqual(IntPtr a, IntPtr b);
}
