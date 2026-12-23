using System.Runtime.InteropServices;
using System.Runtime.Versioning;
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
    private const string WindowName = "Legends Of Idleon";
    private const int WindowHeight = 572;
    private const int WindowWidth = 960;
    private const int ResizeDelayMs = 50;

    private const uint PwClientOnly = 0x1;
    private const uint PwRenderFullContent = 0x2;

    private static IntPtr _cachedWindowHandle = IntPtr.Zero;

    /// <summary>One Frame of the Game window's client area, BGR.</summary>
    public static Mat CaptureScreenShotColor(CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var hwnd = GetWindowHandle();
        EnsureCorrectWindowSize(hwnd, ct);
        return PrintClient(hwnd);
    }

    /// <summary>
    /// The Game window, for Frames and input alike: the only place that looks for
    /// it. Without the live switch there is none.
    /// </summary>
    public static IntPtr GetWindowHandle()
    {
        LiveGame.Require();

        if (_cachedWindowHandle != IntPtr.Zero && IsWindow(_cachedWindowHandle))
            return _cachedWindowHandle;

        _cachedWindowHandle = FindWindow(null, WindowName);

        return _cachedWindowHandle == IntPtr.Zero
            ? throw new GameWindowNotFoundException($"Window '{WindowName}' not found")
            : _cachedWindowHandle;
    }

    private static void EnsureCorrectWindowSize(IntPtr hwnd, CancellationToken ct)
    {
        var (width, height) = GetWindowSize(hwnd);

        if (width == WindowWidth && height == WindowHeight)
            return;

        ResizeWindow(hwnd, ct);
    }

    private static (int width, int height) GetWindowSize(IntPtr hwnd)
    {
        return !GetWindowRect(hwnd, out var rect)
            ? throw new InvalidOperationException("Failed to get window size")
            : (rect.Right - rect.Left, rect.Bottom - rect.Top);
    }

    private static void ResizeWindow(IntPtr hwnd, CancellationToken ct)
    {
        GetWindowRect(hwnd, out var rect);
        MoveWindow(hwnd, rect.Left, rect.Top, WindowWidth, WindowHeight, true);
        Task.Delay(ResizeDelayMs, ct).Wait(ct);
    }

    /// <summary>
    /// PrintWindow(PW_CLIENTONLY | PW_RENDERFULLCONTENT) into a top-down 32-bit
    /// DIB, copied out as a BGR Frame.
    /// </summary>
    private static Mat PrintClient(IntPtr hwnd)
    {
        if (!GetClientRect(hwnd, out var client))
            throw new InvalidOperationException("Failed to get the Game window's client area");
        var width = client.Right - client.Left;
        var height = client.Bottom - client.Top;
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
            var frame = bgra.CvtColor(ColorConversionCodes.BGRA2BGR);
            if (IsAllBlack(frame))
            {
                frame.Dispose();
                throw new InvalidOperationException("PrintWindow returned an all-black Frame");
            }
            return frame;
        }
        finally
        {
            if (previous != IntPtr.Zero) SelectObject(memoryDc, previous);
            if (dib != IntPtr.Zero) DeleteObject(dib);
            if (memoryDc != IntPtr.Zero) DeleteDC(memoryDc);
            ReleaseDC(IntPtr.Zero, screenDc);
        }
    }

    private static bool IsAllBlack(Mat frame)
    {
        using var gray = frame.CvtColor(ColorConversionCodes.BGR2GRAY);
        return Cv2.CountNonZero(gray) == 0;
    }

    #region P/Invoke

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string? lpClassName, string lpWindowName);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out Rect lpRect);

    [DllImport("user32.dll")]
    private static extern bool GetClientRect(IntPtr hWnd, out Rect lpRect);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool MoveWindow(IntPtr hWnd, int x, int y, int nWidth, int nHeight, bool bRepaint);

    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr hWnd);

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
