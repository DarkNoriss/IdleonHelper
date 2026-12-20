// Probe for #226: are Frames of the Game window fresh while the session is locked?
// Usage: dotnet run -- [--seconds 60] [--interval 1000] [--lock-after 0] [--cover-after 0] [--cover-for 10] [--out dir] [--clicks "t:x,y;t:x,y"]
// --clicks posts a left click (as the backend does) at client x,y once t seconds have passed.
// --cover-after shows a topmost, non-activating window over the Game window (Chromium's
// native occlusion tracking then marks it occluded, as it does on lock).
// Each tick logs the session state and an FNV hash + mean of a WGC Frame and of a
// PrintWindow(PW_RENDERFULLCONTENT) Frame. A hash that stops changing = frozen.
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using IdleonHelperBackend.Utils;
using OpenCvSharp;
using OpenCvSharp.Extensions;

int seconds = 60, interval = 1000, lockAfter = 0, coverAfter = 0, coverFor = 10;
var clicks = new List<(double t, int x, int y)>();
string outDir = Path.Combine(Path.GetTempPath(), "capture-probe-226");
for (var i = 0; i < args.Length - 1; i++)
{
  switch (args[i])
  {
    case "--seconds": seconds = int.Parse(args[i + 1]); break;
    case "--interval": interval = int.Parse(args[i + 1]); break;
    case "--lock-after": lockAfter = int.Parse(args[i + 1]); break;
    case "--out": outDir = args[i + 1]; break;
    case "--cover-after": coverAfter = int.Parse(args[i + 1]); break;
    case "--clicks":
      foreach (var c in args[i + 1].Split(';'))
      {
        var parts = c.Split(':', ',');
        clicks.Add((double.Parse(parts[0], System.Globalization.CultureInfo.InvariantCulture), int.Parse(parts[1]), int.Parse(parts[2])));
      }
      break;
    case "--cover-for": coverFor = int.Parse(args[i + 1]); break;
  }
}
Directory.CreateDirectory(outDir);
var logPath = Path.Combine(outDir, "log.tsv");
using var log = new StreamWriter(logPath) { AutoFlush = true };
void Line(string s) { Console.WriteLine(s); log.WriteLine(s); }
Line("t_s\tlocked\tconnect\twgc_ms\twgc_hash\twgc_mean\tpw_ok\tpw_ms\tpw_hash\tpw_mean\tpw_changed_px");

var hwnd = WindowCapture.GetWindowHandle();
var start = DateTime.UtcNow;
var locked = false;
Mat? prevPw = null;
CoverForm? cover = null;
var coverDone = false;
var tick = 0;
while ((DateTime.UtcNow - start).TotalSeconds < seconds)
{
  var t = (DateTime.UtcNow - start).TotalSeconds;
  foreach (var c in clicks.Where(c => c.t <= t).ToList())
  {
    var lp = (IntPtr)((c.y << 16) | (c.x & 0xFFFF));
    PostMessage(hwnd, 0x0201, 1, lp);
    Thread.Sleep(50);
    PostMessage(hwnd, 0x0202, 0, lp);
    clicks.Remove(c);
    Line($"# clicked {c.x},{c.y}");
    Thread.Sleep(500);
  }
  if (coverAfter > 0 && cover == null && !coverDone && t >= coverAfter)
  {
    GetWindowRect(hwnd, out var wr);
    cover = CoverForm.ShowOver(wr.Left, wr.Top, wr.Right - wr.Left, wr.Bottom - wr.Top);
    Line("# covered");
  }
  if (cover != null && t >= coverAfter + coverFor) { cover.CloseFromAnyThread(); cover = null; coverDone = true; Line("# uncovered"); }
  if (lockAfter > 0 && !locked && t >= lockAfter) { LockWorkStation(); locked = true; Thread.Sleep(1500); continue; }

  string wgc;
  var sw = System.Diagnostics.Stopwatch.StartNew();
  try
  {
    using var m = WindowCapture.CaptureScreenShotColor(CancellationToken.None);
    wgc = $"{sw.ElapsedMilliseconds}\t{Hash(m):x16}\t{m.Mean().Val0:F1}";
    if (tick % 10 == 0) m.SaveImage(Path.Combine(outDir, $"wgc-{tick:D4}.png"));
  }
  catch (Exception e) { wgc = $"{sw.ElapsedMilliseconds}\tERR:{e.GetType().Name}:{e.Message.Replace('\t', ' ')}\t"; }

  string pw;
  sw.Restart();
  try
  {
    GetClientRect(hwnd, out var r);
    using var bmp = new Bitmap(r.Right, r.Bottom, PixelFormat.Format32bppArgb);
    bool ok;
    using (var g = Graphics.FromImage(bmp))
    {
      var hdc = g.GetHdc();
      ok = PrintWindow(hwnd, hdc, PwClientOnly | PwRenderFullContent);
      g.ReleaseHdc(hdc);
    }
    using var m = bmp.ToMat();
    var changed = -1;
    if (prevPw != null && prevPw.Size() == m.Size())
    {
      using var d = new Mat();
      Cv2.Absdiff(m, prevPw, d);
      using var g1 = d.CvtColor(ColorConversionCodes.BGRA2GRAY);
      changed = Cv2.CountNonZero(g1.Threshold(16, 255, ThresholdTypes.Binary));
    }
    prevPw?.Dispose();
    prevPw = m.Clone();
    pw = $"{ok}\t{sw.ElapsedMilliseconds}\t{Hash(m):x16}\t{m.Mean().Val0:F1}\t{changed}";
    if (true) m.SaveImage(Path.Combine(outDir, $"pw-{tick:D4}.png"));
  }
  catch (Exception e) { pw = $"False\t{sw.ElapsedMilliseconds}\tERR:{e.GetType().Name}\t"; }

  Line($"{t:F1}\t{Session.IsLocked()}\t{ConnectState()}\t{wgc}\t{pw}");
  tick++;
  Thread.Sleep(interval);
}
Line($"# done, log at {logPath}");

static ulong Hash(Mat m)
{
  var bytes = new byte[m.Total() * m.ElemSize()];
  Marshal.Copy(m.Data, bytes, 0, bytes.Length);
  ulong h = 14695981039346656037;
  foreach (var b in bytes) { h ^= b; h *= 1099511628211; }
  return h;
}

static string ConnectState()
{
  // WTSConnectState for the current session: 0 Active, 1 Connected, 4 Disconnected...
  if (!WTSQuerySessionInformation(IntPtr.Zero, -1, 8, out var buf, out _)) return "?";
  try { return ((WtsState)Marshal.ReadInt32(buf)).ToString(); } finally { WTSFreeMemory(buf); }
}

partial class Program
{
  const uint PwClientOnly = 0x1, PwRenderFullContent = 0x2;
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd, out RECT r);
  [DllImport("user32.dll")] static extern bool LockWorkStation();
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
  [DllImport("wtsapi32.dll")] static extern bool WTSQuerySessionInformation(IntPtr server, int session, int infoClass, out IntPtr buffer, out int bytes);
  [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr p);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
  enum WtsState { Active, Connected, ConnectQuery, Shadow, Disconnected, Idle, Listen, Reset, Down, Init }
}

class CoverForm : System.Windows.Forms.Form
{
  protected override bool ShowWithoutActivation => true;
  protected override System.Windows.Forms.CreateParams CreateParams
  {
    get { var p = base.CreateParams; p.ExStyle |= 0x08000000 /* NOACTIVATE */ | 0x8 /* TOPMOST */ | 0x80 /* TOOLWINDOW */; return p; }
  }
  public static CoverForm ShowOver(int x, int y, int w, int h)
  {
    CoverForm? f = null;
    var ready = new ManualResetEventSlim();
    var th = new Thread(() =>
    {
      f = new CoverForm { FormBorderStyle = System.Windows.Forms.FormBorderStyle.None, StartPosition = System.Windows.Forms.FormStartPosition.Manual,
        Bounds = new System.Drawing.Rectangle(x - 20, y - 20, w + 40, h + 40), BackColor = System.Drawing.Color.Black, TopMost = true, ShowInTaskbar = false };
      f.Shown += (_, _) => ready.Set();
      System.Windows.Forms.Application.Run(f);
    });
    th.SetApartmentState(ApartmentState.STA);
    th.IsBackground = true;
    th.Start();
    ready.Wait();
    return f!;
  }
  public void CloseFromAnyThread() => BeginInvoke(Close);
}
