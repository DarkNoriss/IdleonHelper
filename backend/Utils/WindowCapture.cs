using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using IdleonHelperBackend.Protocol;
using IdleonHelperBackend.Vision;
using OpenCvSharp;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// Takes Frames of the Game window with PrintWindow (ADR 0016): the game paints
/// its client area into a bitmap of ours when asked, so a Frame is fresh while
/// the Windows session is locked or its RDP client is disconnected. PrintWindow
/// is synchronous: the game answers it on its own UI thread, and the call blocks
/// its caller until the paint is done. A failed or all-black PrintWindow is an
/// error; there is no other capture path.
/// </summary>
[SupportedOSPlatform("windows10.0.19041.0")]
public static class WindowCapture
{
    private const uint PwClientOnly = 0x1;
    private const uint PwRenderFullContent = 0x2;

    /// <summary>How long the game may take to show its picture at a new size. A guess: over 0.3 s was seen.</summary>
    private static readonly TimeSpan LayoutLimit = TimeSpan.FromSeconds(3);
    private const int LayoutPollMs = 50;
    private static readonly TimeSpan ExactLimit = TimeSpan.FromSeconds(2);

    /// <summary>A window of one size on one display, and where the picture was measured to lie in it.</summary>
    private sealed record Measured(IntPtr Window, int Dpi, Viewport At);

    private static volatile Measured? _measured;

    /// <summary>
    /// One Frame, BGR, and the process it is of. Where the
    /// title bar is higher, the picture is cut out below it; at a size that does
    /// not show it pixel for pixel, its pixels are won back (ADR 0123).
    /// </summary>
    internal static (Mat Image, int ProcessId) Capture(GameWindow window, CancellationToken ct)
    {
        var hwnd = window.Fitted(ct);
        var (client, at) = Print(window, hwnd, ct);
        if (at.IsFrame) return (client, GameWindow.ProcessId(hwnd));
        using (client) return (PictureScaler.ToFrame(client, at), GameWindow.ProcessId(hwnd));
    }

    /// <summary>
    /// The Game window at its right size, for input as for Frames. Without the
    /// live switch there is none.
    /// </summary>
    public static IntPtr GetWindowHandle(CancellationToken ct) => LiveGame.Require().Fitted(ct);

    /// <summary>
    /// The Game window and where its picture lies, to send a point of a Frame
    /// to the right pixel. Measured on a picture of its own when no Frame of
    /// this size was taken yet.
    /// </summary>
    internal static (IntPtr Window, Viewport At) Target(CancellationToken ct)
    {
        var window = LiveGame.Require();
        var hwnd = window.Fitted(ct);
        if (Known(hwnd, ClientSize(hwnd)) is { } known) return (hwnd, known);
        var (client, at) = Print(window, hwnd, ct);
        client.Dispose();
        return (hwnd, at);
    }

    private static Viewport? Known(IntPtr hwnd, (int Width, int Height) client)
    {
        var dpi = GameWindow.Dpi(hwnd);
        var expected = Viewport.Expected(client.Width, client.Height, dpi);
        if (expected.IsFrame) return expected;
        return _measured is { } last && last.Window == hwnd && last.Dpi == dpi &&
               (last.At.ClientWidth, last.At.ClientHeight) == client
            ? last.At
            : null;
    }

    /// <summary>
    /// The client area and where the picture lies in it. After a change of size
    /// the game takes a moment to lay its picture out anew, so a window that
    /// cannot be measured is looked at again for a while. Then it is an error: a
    /// guess would click beside things.
    /// </summary>
    private static (Mat Client, Viewport At) Print(GameWindow window, IntPtr hwnd, CancellationToken ct)
    {
        var waited = Stopwatch.StartNew();
        while (true)
        {
            var client = PrintClient(hwnd);
            if (Known(hwnd, (client.Width, client.Height)) is { } known) return (client, known);
            if (Measure(hwnd, client) is { } at)
            {
                if (!window.IsFit(hwnd)) return (client, at);
                // At this size the picture begins right under the title bar.
                var exact = Viewport.Exact(at.Top);
                using (client)
                using (var frame = PictureScaler.ToFrame(client, at))
                {
                    if (PrintExact(window, hwnd, exact, frame, ct) is { } own) return (own, exact);
                }
                // Back at the larger size, whose place in it is known.
                _measured = new Measured(hwnd, GameWindow.Dpi(hwnd), at);
                window.Fitted(ct);
                return (PrintLaidOut(hwnd, at, ct), at);
            }
            var size = $"{client.Width}x{client.Height}";
            client.Dispose();
            if (waited.Elapsed >= LayoutLimit)
                throw new InvalidOperationException(
                    $"Cannot tell where the game's picture lies in its {size} window (display scaling {Scaling(hwnd)} %)");
            if (ct.WaitHandle.WaitOne(LayoutPollMs)) ct.ThrowIfCancellationRequested();
        }
    }

    /// <summary>
    /// The window made the size in which the picture is exact, and its client
    /// area once it shows there what `frame` shows. Null, and the size as it
    /// was, when it does not: with some display scalings the rounding leaves it
    /// a pixel larger.
    /// </summary>
    private static Mat? PrintExact(GameWindow window, IntPtr hwnd, Viewport exact, Mat frame, CancellationToken ct)
    {
        window.UseSize(hwnd, (exact.ClientWidth, exact.ClientHeight));
        var isExact = false;
        try
        {
            window.Fitted(ct);
            var waited = Stopwatch.StartNew();
            do
            {
                var client = PrintClient(hwnd);
                if ((client.Width, client.Height) == (exact.ClientWidth, exact.ClientHeight))
                {
                    using var now = PictureScaler.ToFrame(client, exact);
                    if (PictureScaler.IsSamePlace(now, frame))
                    {
                        isExact = true;
                        _measured = new Measured(hwnd, GameWindow.Dpi(hwnd), exact);
                        Log.Info($"Game window {client.Width}x{client.Height}: the picture stands in it pixel for pixel");
                        return client;
                    }
                }
                client.Dispose();
                if (ct.WaitHandle.WaitOne(LayoutPollMs)) ct.ThrowIfCancellationRequested();
            } while (waited.Elapsed < ExactLimit);
        }
        finally
        {
            if (!isExact) window.UseSize(hwnd, null);
        }
        Log.Info("The Game window does not show its picture pixel for pixel: Frames are worked out from a larger one, "
            + "and what goes by exact colours may not be read");
        return null;
    }

    /// <summary>The client area at the size of `at`, once the game has laid out its picture there again.</summary>
    private static Mat PrintLaidOut(IntPtr hwnd, Viewport at, CancellationToken ct)
    {
        var waited = Stopwatch.StartNew();
        while (true)
        {
            var client = PrintClient(hwnd);
            if ((client.Width, client.Height) == (at.ClientWidth, at.ClientHeight) && ViewportFinder.Fits(client, at)) return client;
            client.Dispose();
            if (waited.Elapsed >= LayoutLimit) throw new InvalidOperationException("The Game window did not show its picture again after a change of size");
            if (ct.WaitHandle.WaitOne(LayoutPollMs)) ct.ThrowIfCancellationRequested();
        }
    }

    private static Viewport? Measure(IntPtr hwnd, Mat client)
    {
        var dpi = GameWindow.Dpi(hwnd);
        if (ViewportFinder.Find(client, Viewport.Expected(client.Width, client.Height, dpi)) is not { } found) return null;
        var at = found.At;
        _measured = new Measured(hwnd, dpi, at);
        Log.Info($"Game window {client.Width}x{client.Height} at display scaling {Scaling(hwnd)} %: "
            + $"title bar {at.TitleBar}, picture {at.Width}x{at.Height} at {at.Left},{at.Top}, misfit {found.Misfit:F4}");
        return at;
    }

    private static int Scaling(IntPtr hwnd) => GameWindow.Dpi(hwnd) * 100 / 96;

    private static (int Width, int Height) ClientSize(IntPtr hwnd) =>
        GetClientRect(hwnd, out var client)
            ? (client.Right - client.Left, client.Bottom - client.Top)
            : throw new InvalidOperationException("Failed to get the Game window's client area");

    /// <summary>
    /// PrintWindow(PW_CLIENTONLY | PW_RENDERFULLCONTENT) into a top-down 32-bit
    /// DIB, copied out as a BGR Frame.
    /// </summary>
    private static Mat PrintClient(IntPtr hwnd)
    {
        var (width, height) = ClientSize(hwnd);
        if (width <= 0 || height <= 0)
            throw new InvalidOperationException(
                $"PrintWindow failed: the Game window's client area is {width}x{height} (minimized?)");

        var header = new BitmapInfoHeader
        {
            Size = (uint)Marshal.SizeOf<BitmapInfoHeader>(),
            Width = width,
            Height = -height, // negative: top-down rows
            Planes = 1,
            BitCount = 32,
            Compression = 0, // BI_RGB
        };

        var screenDc = GetDC(IntPtr.Zero);
        if (screenDc == IntPtr.Zero)
            throw new InvalidOperationException("PrintWindow failed: no screen device context");
        var memoryDc = IntPtr.Zero;
        var dib = IntPtr.Zero;
        var previous = IntPtr.Zero;
        try
        {
            memoryDc = CreateCompatibleDC(screenDc);
            if (memoryDc == IntPtr.Zero)
                throw new InvalidOperationException("PrintWindow failed: no memory device context");
            dib = CreateDIBSection(memoryDc, ref header, 0, out var bits, IntPtr.Zero, 0);
            if (dib == IntPtr.Zero || bits == IntPtr.Zero)
                throw new InvalidOperationException($"PrintWindow failed: no {width}x{height} bitmap");
            previous = SelectObject(memoryDc, dib);

            if (!PrintWindow(hwnd, memoryDc, PwClientOnly | PwRenderFullContent))
                throw new InvalidOperationException(
                    $"PrintWindow failed (error {Marshal.GetLastWin32Error()})");
            GdiFlush();

            using var bgra = Mat.FromPixelData(height, width, MatType.CV_8UC4, bits);
            return RequirePicture(bgra.CvtColor(ColorConversionCodes.BGRA2BGR));
        }
        finally
        {
            if (previous != IntPtr.Zero) SelectObject(memoryDc, previous);
            if (dib != IntPtr.Zero) DeleteObject(dib);
            if (memoryDc != IntPtr.Zero) DeleteDC(memoryDc);
            ReleaseDC(IntPtr.Zero, screenDc);
        }
    }

    /// <summary>The Frame given; an all-black one is disposed and is an error.</summary>
    internal static Mat RequirePicture(Mat frame)
    {
        using var gray = frame.CvtColor(ColorConversionCodes.BGR2GRAY);
        if (Cv2.CountNonZero(gray) != 0) return frame;
        frame.Dispose();
        throw new InvalidOperationException("PrintWindow returned an all-black Frame");
    }

    #region P/Invoke

    [DllImport("user32.dll")]
    private static extern bool GetClientRect(IntPtr hWnd, out Rect lpRect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);

    [DllImport("user32.dll")]
    private static extern IntPtr GetDC(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern int ReleaseDC(IntPtr hWnd, IntPtr hdc);

    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateCompatibleDC(IntPtr hdc);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr hdc);

    [DllImport("gdi32.dll")]
    private static extern IntPtr CreateDIBSection(
        IntPtr hdc, ref BitmapInfoHeader pbmi, uint usage, out IntPtr ppvBits, IntPtr hSection, uint offset);

    [DllImport("gdi32.dll")]
    private static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteObject(IntPtr ho);

    [DllImport("gdi32.dll")]
    private static extern bool GdiFlush();

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    /// <summary>BITMAPINFOHEADER; with BI_RGB a BITMAPINFO needs no colour table.</summary>
    [StructLayout(LayoutKind.Sequential)]
    private struct BitmapInfoHeader
    {
        public uint Size;
        public int Width;
        public int Height;
        public ushort Planes;
        public ushort BitCount;
        public uint Compression;
        public uint SizeImage;
        public int XPelsPerMeter;
        public int YPelsPerMeter;
        public uint ClrUsed;
        public uint ClrImportant;
    }

    #endregion
}

/// <summary>The Game window is not open.</summary>
public class GameWindowNotFoundException(string message) : InvalidOperationException(message);
