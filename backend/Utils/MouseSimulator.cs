using System.Drawing;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using IdleonHelperBackend.Vision;

namespace IdleonHelperBackend.Utils;

[SupportedOSPlatform("windows10.0.19041.0")]
public static class MouseSimulator
{
  public static async Task Click(
    Point point,
    CancellationToken ct,
    int times,
    int interval,
    int holdTime
  )
  {
    ct.ThrowIfCancellationRequested();

    var (hWnd, at) = WindowCapture.Target(ct);
    var lParam = Pack(at, point);

    for (var i = 0; i < times; i++)
    {
      ct.ThrowIfCancellationRequested();

      PostMessage(hWnd, (uint)MouseMessages.WmLbuttondown, 1, lParam);
      try
      {
        await Task.Delay(holdTime, ct);
      }
      finally
      {
        // Released even when cancelled mid-hold, so no button stays down.
        PostMessage(hWnd, (uint)MouseMessages.WmLbuttonup, 0, lParam);
      }

      await Task.Delay(interval, ct);
    }
  }

  public static async Task Drag(
    Point start,
    Point end,
    CancellationToken ct,
    int interval,
    int stepSize,
    int stepDelay,
    int holdTime,
    bool instant = false
  )
  {
    ct.ThrowIfCancellationRequested();

    var (hwnd, at) = WindowCapture.Target(ct);
    var current = start;

    PostMessage(hwnd, (uint)MouseMessages.WmLbuttondown, 1, Pack(at, start));
    try
    {
      await Task.Delay(holdTime, ct);

      if (!instant)
      {
        var steps = Math.Max(5, (int)Math.Ceiling(Distance(start, end) / stepSize));
        var control1 = GenerateControlPoint(start, end, 0.33);
        var control2 = GenerateControlPoint(start, end, 0.67);

        for (var i = 1; i <= steps; i++)
        {
          ct.ThrowIfCancellationRequested();

          var next = CalculateBezierPoint((double)i / steps, start, control1, control2, end);
          if (next == current)
          {
            continue;
          }

          PostMessage(hwnd, (uint)MouseMessages.WmMousemove, 1, Pack(at, next));
          current = next;
          await Task.Delay(stepDelay, ct);
        }
      }

      PostMessage(hwnd, (uint)MouseMessages.WmMousemove, 1, Pack(at, end));
      current = end;
      await Task.Delay(holdTime, ct);
    }
    finally
    {
      // Released where the cursor is, also when cancelled mid-drag.
      PostMessage(hwnd, (uint)MouseMessages.WmLbuttonup, 0, Pack(at, current));
    }

    await Task.Delay(interval, ct);
  }

  /// <summary>Drags back and forth between two points until the duration passes.</summary>
  public static async Task DragFor(
    Point start,
    Point end,
    int durationMs,
    CancellationToken ct,
    int stepSize,
    int stepDelay,
    int holdTime
  )
  {
    ct.ThrowIfCancellationRequested();

    if (durationMs <= 0)
    {
      throw new ArgumentException("durationMs must be greater than 0");
    }

    var (hwnd, at) = WindowCapture.Target(ct);
    var current = start;
    var stopwatch = System.Diagnostics.Stopwatch.StartNew();

    PostMessage(hwnd, (uint)MouseMessages.WmLbuttondown, 1, Pack(at, start));
    try
    {
      await Task.Delay(holdTime, ct);

      var goingToEnd = true;
      while (stopwatch.ElapsedMilliseconds < durationMs)
      {
        var from = goingToEnd ? start : end;
        var to = goingToEnd ? end : start;
        var steps = Math.Max(5, (int)Math.Ceiling(Distance(from, to) / stepSize));
        var control1 = GenerateControlPoint(from, to, 0.33);
        var control2 = GenerateControlPoint(from, to, 0.67);

        for (var i = 1; i <= steps && stopwatch.ElapsedMilliseconds < durationMs; i++)
        {
          ct.ThrowIfCancellationRequested();

          current = CalculateBezierPoint((double)i / steps, from, control1, control2, to);
          PostMessage(hwnd, (uint)MouseMessages.WmMousemove, 1, Pack(at, current));
          await Task.Delay(stepDelay, ct);
        }

        goingToEnd = !goingToEnd;
      }
    }
    finally
    {
      PostMessage(hwnd, (uint)MouseMessages.WmLbuttonup, 0, Pack(at, current));
    }
  }

  private static double Distance(Point a, Point b) =>
    Math.Sqrt(Math.Pow(b.X - a.X, 2) + Math.Pow(b.Y - a.Y, 2));

  private static Point GenerateControlPoint(Point start, Point end, double position)
  {
    var midX = start.X + (int)((end.X - start.X) * position);
    var midY = start.Y + (int)((end.Y - start.Y) * position);

    var dx = end.X - start.X;
    var dy = end.Y - start.Y;
    var distance = Math.Sqrt(dx * dx + dy * dy);

    var offset = (int)(distance * 0.1);
    offset = Math.Min(offset, 30);

    return new Point(midX + offset, midY - offset);
  }

  private static Point CalculateBezierPoint(double t, Point p0, Point p1, Point p2, Point p3)
  {
    var u = 1 - t;
    var tt = t * t;
    var uu = u * u;
    var uuu = uu * u;
    var ttt = tt * t;

    var x = (int)(uuu * p0.X + 3 * uu * t * p1.X + 3 * u * tt * p2.X + ttt * p3.X);
    var y = (int)(uuu * p0.Y + 3 * uu * t * p1.Y + 3 * u * tt * p2.Y + ttt * p3.Y);

    return new Point(x, y);
  }

  public static async Task Scroll(Point point, int delta, int times, CancellationToken ct, int interval = 100)
  {
    var (hWnd, at) = WindowCapture.Target(ct);

    var clientLParam = (IntPtr)Pack(at, point);

    // Convert to screen coordinates for WM_MOUSEWHEEL (requires screen coords in lParam)
    var (x, y) = at.ToClient(point.X, point.Y);
    var pt = new PointStruct { X = x, Y = y };
    ClientToScreen(hWnd, ref pt);
    var screenLParam = (IntPtr)MakeLong(pt.X, pt.Y);

    // Move mouse so game detects cursor position (client coords)
    PostMessage(hWnd, (uint)MouseMessages.WmMousemove, IntPtr.Zero, clientLParam);

    // Scroll (screen coords in lParam)
    for (var i = 0; i < times; i++)
    {
      ct.ThrowIfCancellationRequested();

      var wParam = (IntPtr)(delta << 16);
      PostMessage(hWnd, WmMousewheel, wParam, screenLParam);

      if (i < times - 1)
        await Task.Delay(interval, ct);
    }
  }

  /// <summary>Puts the mouse over a point: one move with no button held, and nothing else.</summary>
  public static Task Hover(Point point, CancellationToken ct)
  {
    ct.ThrowIfCancellationRequested();

    var (hWnd, at) = WindowCapture.Target(ct);
    PostMessage(hWnd, (uint)MouseMessages.WmMousemove, IntPtr.Zero, Pack(at, point));
    return Task.CompletedTask;
  }

  /// <summary>A point of a Frame, as the window pixel a mouse message names.</summary>
  private static int Pack(Viewport at, Point point)
  {
    var (x, y) = at.ToClient(point.X, point.Y);
    return MakeLong(x, y);
  }

  private static int MakeLong(int low, int high)
  {
    return (high << 16) | (low & 0xFFFF);
  }

  private const uint WmMousewheel = 0x020A;

  [StructLayout(LayoutKind.Sequential)]
  private struct PointStruct { public int X; public int Y; }

  [DllImport("User32.dll")]
  private static extern bool ClientToScreen(IntPtr hWnd, ref PointStruct lpPoint);

  [DllImport("User32.dll")]
  private static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

  private enum MouseMessages
  {
    WmLbuttondown = 0x0201,
    WmLbuttonup = 0x0202,
    WmMousemove = 0x0200,
  }
}