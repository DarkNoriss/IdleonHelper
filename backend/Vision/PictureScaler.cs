using System.Numerics;
using System.Runtime.InteropServices;
using OpenCvSharp;

namespace IdleonHelperBackend.Vision;

/// <summary>
/// Undoes the game's scaling. The game draws its picture at 960x540 and puts it
/// into the window bilinearly, so every window pixel is a known mix of at most
/// two game pixels in each direction. From scale 1 up there are at least as
/// many window pixels as game pixels, and the game's pixels come back by least
/// squares: most of them exactly, nearly all to within 1 level of 255. Below 1 some
/// detail is gone for good, so the app does not read a window that small.
/// </summary>
public static class PictureScaler
{
  /// <summary>A graphics card mixes in steps of 1/256; with that, the live game's window came out as reckoned.</summary>
  private const double WeightSteps = 256;

  /// <summary>How strongly a pixel is held to its bilinear reading: only felt where the window does not tell.</summary>
  private const float Hold = 0.002f;

  /// <summary>
  /// The window holds rounded levels, so a pixel comes back up to about 3 off.
  /// At the two ends that matters most: readers ask for V 255 and for V 1, and
  /// the game draws its text in pure white on pure black. What lies within that
  /// of an end is taken for the end.
  /// </summary>
  private const int EndWithin = 3;

  private static readonly byte[] Ends =
    [.. Enumerable.Range(0, 256).Select(v => (byte)(v <= EndWithin ? 0 : v >= 255 - EndWithin ? 255 : v))];

  /// <summary>A Frame, 960x572 BGR, of a client area at any size.</summary>
  public static Mat ToFrame(Mat client, Viewport at)
  {
    if (at.IsFrame) return client.Clone();
    var frame = new Mat(Viewport.FrameHeight, Viewport.PictureWidth, MatType.CV_8UC3);
    var barHeight = Math.Clamp(at.TitleBar, 1, client.Height);
    using (var bar = new Mat(client, new Rect(0, 0, client.Width, barHeight)))
    using (var to = new Mat(frame, new Rect(0, 0, frame.Width, Viewport.FrameTitleBar)))
      Cv2.Resize(bar, to, to.Size(), 0, 0, InterpolationFlags.Area);

    using var place = new Mat(frame, new Rect(0, Viewport.FrameTitleBar, Viewport.PictureWidth, Viewport.PictureHeight));
    if (at.IsExact)
    {
      using var own = new Mat(client, new Rect(at.Left, at.Top, Viewport.PictureWidth, Viewport.PictureHeight));
      own.CopyTo(place);
      return frame;
    }

    using var wide = new Mat();
    client.ConvertTo(wide, MatType.CV_32F);
    using var rows = Solve(wide, Viewport.PictureHeight, at.Top, at.Height);
    using var turned = rows.T().ToMat();
    using var columns = Solve(turned, Viewport.PictureWidth, at.Left, at.Width);
    using var picture = columns.T().ToMat();
    picture.ConvertTo(place, MatType.CV_8U);
    using var ends = Mat.FromPixelData(1, 256, MatType.CV_8U, Ends);
    Cv2.LUT(place, ends, place);
    return frame;
  }

  /// <summary>
  /// The `size` source rows behind the rows of `seen`. Each seen row mixes two
  /// neighbours, so the normal equations are tridiagonal; whole rows are
  /// eliminated at once.
  /// </summary>
  private static Mat Solve(Mat seen, int size, int start, int length)
  {
    var scale = length / (double)size;
    var width = seen.Width * seen.Channels();
    var diagonal = new float[size];
    var next = new float[size];
    var solved = new Mat(size, seen.Width, seen.Type(), Scalar.All(0));

    var (first, last) = (Math.Max(0, start), Math.Min(seen.Height, start + length) - 1);
    for (var row = first; row <= last; row++)
    {
      var (i, share) = Mix((row + 0.5 - start) / scale - 0.5, size);
      var values = Row(seen, row, width);
      diagonal[i] += (1 - share) * (1 - share);
      Add(Row(solved, i, width), values, 1 - share);
      if (share == 0) continue;
      diagonal[i + 1] += share * share;
      next[i] += share * (1 - share);
      Add(Row(solved, i + 1, width), values, share);
    }

    for (var i = 0; i < size; i++)
    {
      var (row, share) = Mix((i + 0.5) * scale + start - 0.5, seen.Height);
      diagonal[i] += Hold;
      Add(Row(solved, i, width), Row(seen, row, width), Hold * (1 - share));
      if (share > 0) Add(Row(solved, i, width), Row(seen, row + 1, width), Hold * share);
    }

    for (var i = 1; i < size; i++)
    {
      var factor = next[i - 1] / diagonal[i - 1];
      diagonal[i] -= factor * next[i - 1];
      Add(Row(solved, i, width), Row(solved, i - 1, width), -factor);
    }
    for (var i = size - 1; i >= 0; i--)
    {
      if (i < size - 1) Add(Row(solved, i, width), Row(solved, i + 1, width), -next[i]);
      Multiply(Row(solved, i, width), 1 / diagonal[i]);
    }
    return solved;
  }

  /// <summary>
  /// Whether two Frames show one picture at the same place, though parts of it
  /// moved in between: far fewer pixels differ than with one of them a pixel
  /// aside. A picture that is a pixel too wide is no better than one aside.
  /// </summary>
  internal static bool IsSamePlace(Mat one, Mat two)
  {
    var inner = new Rect(1, Viewport.FrameTitleBar + 1, one.Width - 2, one.Height - Viewport.FrameTitleBar - 2);
    using var own = new Mat(one, inner);
    double Differing(int dx, int dy)
    {
      using var other = new Mat(two, inner + new Point(dx, dy));
      using var off = new Mat();
      Cv2.Absdiff(own, other, off);
      using var flat = off.Reshape(1);
      using var clear = flat.GreaterThan(SameWithin).ToMat();
      return Cv2.CountNonZero(clear);
    }
    var aside = new[] { Differing(1, 0), Differing(-1, 0), Differing(0, 1), Differing(0, -1) }.Min();
    return aside > 0 && Differing(0, 0) < SameShare * aside;
  }

  /// <summary>Levels, of 255: more than winning back leaves, and less than an edge moved by half a pixel.</summary>
  private const int SameWithin = 6;
  private const double SameShare = 0.3;

  /// <summary>
  /// How badly `size` game pixels, drawn from `start` over `length`, explain
  /// what is seen in some columns (or turned rows) of the window,
  /// 0 to 1 of its contrast. Only from scale 1 up does it say anything: then
  /// there are more window pixels than game pixels, and only the right place
  /// and scale fit them all.
  /// </summary>
  internal static double Misfit(Mat columns, int size, int start, int length)
  {
    var scale = length / (double)size;
    using var solved = Solve(columns, size, start, length);
    var width = columns.Width * columns.Channels();
    var first = Math.Max(0, start) + 2;
    var last = Math.Min(columns.Height, start + length) - 3;
    double wrong = 0, contrast = 0;
    for (var row = first; row <= last; row++)
    {
      var (i, share) = Mix((row + 0.5 - start) / scale - 0.5, size);
      var seen = Row(columns, row, width);
      var before = Row(columns, row - 1, width);
      var one = Row(solved, i, width);
      var two = Row(solved, share == 0 ? i : i + 1, width);
      for (var x = 0; x < width; x++)
      {
        var off = seen[x] - (one[x] * (1 - share) + two[x] * share);
        var step = seen[x] - before[x];
        wrong += off * off;
        contrast += step * step;
      }
    }
    return contrast == 0 ? 1 : Math.Sqrt(wrong / contrast);
  }

  /// <summary>The two neighbours a place lies between: the first, and the second's share. Held at the edges.</summary>
  private static (int First, float Share) Mix(double place, int size)
  {
    var held = Math.Clamp(place, 0, size - 1);
    var first = Math.Min((int)held, size - 1);
    var share = (float)(Math.Round((held - first) * WeightSteps) / WeightSteps);
    return share == 1 ? (first + 1, 0) : (first, share);
  }

  private static unsafe Span<float> Row(Mat mat, int row, int width) => new((void*)mat.Ptr(row), width);

  private static void Add(Span<float> to, ReadOnlySpan<float> from, float times)
  {
    var wide = MemoryMarshal.Cast<float, Vector<float>>(to);
    var add = MemoryMarshal.Cast<float, Vector<float>>(from);
    var by = new Vector<float>(times);
    for (var i = 0; i < wide.Length; i++) wide[i] += add[i] * by;
    for (var i = wide.Length * Vector<float>.Count; i < to.Length; i++) to[i] += from[i] * times;
  }

  private static void Multiply(Span<float> values, float times)
  {
    var wide = MemoryMarshal.Cast<float, Vector<float>>(values);
    for (var i = 0; i < wide.Length; i++) wide[i] *= times;
    for (var i = wide.Length * Vector<float>.Count; i < values.Length; i++) values[i] *= times;
  }
}
