using IdleonHelperBackend.Utils;
using IdleonHelperBackend.Vision;
using OpenCvSharp;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// `--check-vision`: draws a made-up picture into windows of many sizes as the
/// game does, and checks that it is found there, that its own pixels come back,
/// and that a point goes to the pixel that shows it. Needs no Game window.
/// </summary>
internal static class VisionCheck
{
  /// <summary>The picture in its window, and the dots per inch Windows names for the display.</summary>
  private static readonly (Viewport At, int Dpi)[] Windows =
  [
    // As measured on the live game at 150 %: the picture on whole pixels, one side a little more than the other.
    (new(1200, 715, 48, 6, 48, 1188, 668), 144), (new(1200, 714, 48, 8, 48, 1184, 666), 144),
    (new(1200, 716, 48, 5, 48, 1190, 669), 144), (new(1201, 723, 48, 1, 48, 1200, 675), 144),
    (new(1440, 858, 48, 0, 48, 1440, 810), 144),
    // At 100 %, also when Windows names another scaling.
    (Viewport.Below(1200, 707, 32), 96), (Viewport.Below(1440, 842, 32), 96), (Viewport.Below(1920, 1112, 32), 96),
    (Viewport.Below(3440, 1400, 32), 96), (Viewport.Below(1200, 715, 32), 144),
    // Other scalings, as reckoned: 125 and 200 %.
    (Viewport.Below(1200, 707, 40), 120), (Viewport.Below(1200, 731, 64), 192), (Viewport.Below(1300, 1000, 48), 144),
  ];

  /// <summary>Of 255. The window holds whole levels, and winning pixels back makes that rounding larger. The readers ask for far more.</summary>
  private const double WorstAllowed = 8;

  public static int Run()
  {
    var failures = 0;
    using var picture = Picture();
    foreach (var (truth, dpi) in Windows)
    {
      using var client = Draw(picture, truth);
      var found = ViewportFinder.Find(client, Viewport.Expected(truth.ClientWidth, truth.ClientHeight, dpi));
      var worst = found is { } it ? Worst(picture, client, it.At) : double.PositiveInfinity;
      failures += Report(found?.At == truth && worst <= WorstAllowed,
        $"{truth.ClientWidth}x{truth.ClientHeight}, title bar {truth.TitleBar}, {dpi} dpi", $"found {found}, pixels off by up to {worst}");
    }

    using (var flat = new Mat(723, 1200, MatType.CV_8UC3, new Scalar(40, 40, 40)))
      failures += Report(ViewportFinder.Find(flat, Viewport.Expected(1200, 723, 144)) == null,
        "a window with no picture is not measured", "it was");

    var frame = Viewport.Expected(960, 572, 96);
    failures += Report(frame.IsFrame && frame.ToClient(714, 539) == (714, 539), "a Frame's points stay", "they moved");
    var scaled = Viewport.Expected(1200, 723, 144);
    // The middle of a game pixel, 1.25 times as far from the picture's corner.
    failures += Report(scaled.ToClient(0, 32) == (0, 48) && scaled.ToClient(714, 539) == (893, 682),
      "a point goes to the pixel that shows it", $"{scaled.ToClient(0, 32)}, {scaled.ToClient(714, 539)}");
    failures += Exact(picture);
    failures += Report(GameWindow.FitSize(96) == (960, 572) && GameWindow.FitSize(144) == (1200, 715),
      "the window's size by display scaling", $"{GameWindow.FitSize(96)}, {GameWindow.FitSize(144)}");
    return failures == 0 ? 0 : 1;
  }

  private static int Report(bool isRight, string what, string wrong)
  {
    Console.WriteLine(isRight ? $"ok   {what}" : $"FAIL {what}: {wrong}");
    return isRight ? 0 : 1;
  }

  /// <summary>One size shows the picture as it is, and a picture that is not quite so is told from it.</summary>
  private static int Exact(Mat picture)
  {
    var failures = 0;
    foreach (var bar in new[] { 40, 48, 64 })
    {
      var at = Viewport.Exact(bar);
      using var client = Draw(picture, at);
      using var frame = PictureScaler.ToFrame(client, at);
      using var own = new Mat(frame, new Rect(0, Viewport.FrameTitleBar, picture.Width, picture.Height));
      var worst = Cv2.Norm(own, picture, NormTypes.INF);
      failures += Report(at.IsExact && worst == 0, $"{at.ClientWidth}x{at.ClientHeight}, title bar {bar}: exact", $"off by up to {worst}");

      var larger = Viewport.Below(1200, 667 + bar, bar);
      using var large = Draw(picture, larger);
      using var wonBack = PictureScaler.ToFrame(large, larger);
      failures += Report(PictureScaler.IsSamePlace(frame, wonBack), $"title bar {bar}: the exact picture is known again", "it is not");
      foreach (var other in new[] { at with { Width = 961 }, at with { Height = 541 }, at with { Left = 1 }, at with { Top = bar - 1 } })
      {
        using var drawn = Draw(picture, other);
        using var wrong = PictureScaler.ToFrame(drawn, at);
        failures += Report(!PictureScaler.IsSamePlace(wrong, wonBack),
          $"title bar {bar}: {other.Width}x{other.Height} at {other.Left},{other.Top} is not taken for it", "it is");
      }
    }
    return failures;
  }

  /// <summary>Flat blocks and single pixels, as in the game's own art.</summary>
  private static Mat Picture()
  {
    var random = new Random(1);
    using var blocks = new Mat(Viewport.PictureHeight / 6, Viewport.PictureWidth / 6, MatType.CV_8UC3);
    var picture = new Mat();
    Fill(blocks, () => (byte)random.Next(256));
    Cv2.Resize(blocks, picture, new Size(Viewport.PictureWidth, Viewport.PictureHeight), 0, 0, InterpolationFlags.Nearest);
    for (var i = 0; i < 20_000; i++)
      picture.Set(random.Next(picture.Height), random.Next(picture.Width),
        new Vec3b((byte)random.Next(256), (byte)random.Next(256), (byte)random.Next(256)));
    return picture;
  }

  private static void Fill(Mat mat, Func<byte> next)
  {
    for (var y = 0; y < mat.Height; y++)
    for (var x = 0; x < mat.Width; x++)
      mat.Set(y, x, new Vec3b(next(), next(), next()));
  }

  private static Mat Draw(Mat picture, Viewport at)
  {
    using var exact = new Mat();
    picture.ConvertTo(exact, MatType.CV_32F);
    using var drawn = new Mat();
    Bilinear(exact, drawn, at);
    var client = new Mat();
    drawn.ConvertTo(client, MatType.CV_8U);
    using var bar = new Mat(client, new Rect(0, 0, client.Width, at.TitleBar));
    bar.SetTo(new Scalar(90, 80, 70));
    return client;
  }

  /// <summary>In steps of 1/256, as the live game's window showed.</summary>
  private static float Weight(double share) => (float)(Math.Round(share * 256) / 256);

  private static void Bilinear(Mat from, Mat to, Viewport at)
  {
    to.Create(at.ClientHeight, at.ClientWidth, MatType.CV_32FC3);
    Parallel.For(0, to.Height, y =>
    {
      var sy = Math.Clamp((y + 0.5 - at.Top) * from.Height / at.Height - 0.5, 0, from.Height - 1);
      var y0 = Math.Min((int)sy, from.Height - 2);
      var fy = Weight(sy - y0);
      for (var x = 0; x < to.Width; x++)
      {
        var sx = Math.Clamp((x + 0.5 - at.Left) * from.Width / at.Width - 0.5, 0, from.Width - 1);
        var x0 = Math.Min((int)sx, from.Width - 2);
        var fx = Weight(sx - x0);
        var mixed = new Vec3f();
        for (var c = 0; c < 3; c++)
          mixed[c] =
            (from.At<Vec3f>(y0, x0)[c] * (1 - fx) + from.At<Vec3f>(y0, x0 + 1)[c] * fx) * (1 - fy) +
            (from.At<Vec3f>(y0 + 1, x0)[c] * (1 - fx) + from.At<Vec3f>(y0 + 1, x0 + 1)[c] * fx) * fy;
        to.Set(y, x, mixed);
      }
    });
  }

  /// <summary>The largest error of any pixel, but for the two at each edge, which the window can share with what lies beside.</summary>
  private static double Worst(Mat picture, Mat client, Viewport at)
  {
    using var frame = PictureScaler.ToFrame(client, at);
    const int edge = 2;
    var inner = new Rect(edge, edge, picture.Width - 2 * edge, picture.Height - 2 * edge);
    using var back = new Mat(frame, new Rect(edge, Viewport.FrameTitleBar + edge, inner.Width, inner.Height));
    using var own = new Mat(picture, inner);
    return Cv2.Norm(back, own, NormTypes.INF);
  }
}
