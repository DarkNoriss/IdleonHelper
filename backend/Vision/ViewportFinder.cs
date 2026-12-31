using OpenCvSharp;

namespace IdleonHelperBackend.Vision;

/// <summary>
/// Measures where the game's picture lies in the window. The window's size and
/// the display scaling give it to within a few pixels; the game rounds more
/// than once on the way. It is where game pixels explain the window best, and
/// the rows and the columns are looked for each on their own.
/// </summary>
public static class ViewportFinder
{
  private const int Lines = 48;

  /// <summary>How far each edge and length may be from what is expected; 2 was the most seen.</summary>
  private const int Around = 3;

  /// <summary>
  /// The smallest scale the app reads. Near 1 there is hardly a window pixel to
  /// spare, so neither the place nor the game's pixels are sure.
  /// </summary>
  public const double ReadableFrom = 1.1;

  /// <summary>The right place left 0.003 to 0.012 unexplained on the live game at scale 1.25 to 2.53.</summary>
  private const double GoodMisfit = 0.05;

  /// <summary>
  /// A place that is a whole number of game pixels aside explains the window as
  /// well, but for the edges. Of places this close, the nearest to the expected
  /// one counts.
  /// </summary>
  private const double SameMisfit = 0.002;

  /// <summary>The viewport, and how much of the picture it leaves unexplained; null when it cannot be measured.</summary>
  public static (Viewport At, double Misfit)? Find(Mat client, Viewport expected)
  {
    // The bar may also have its usual height on a scaled display.
    foreach (var bar in new[] { expected.TitleBar, Viewport.FrameTitleBar }.Distinct())
    {
      var guess = Viewport.Below(expected.ClientWidth, expected.ClientHeight, bar);
      if (guess.Scale < ReadableFrom) continue;
      using var columns = Columns(client, guess);
      using var rows = Rows(client, guess);
      if (Best(columns, Viewport.PictureHeight, guess.Top, guess.Height) is { Misfit: <= GoodMisfit } down &&
          Best(rows, Viewport.PictureWidth, guess.Left, guess.Width) is { Misfit: <= GoodMisfit } across)
        return (guess with { Top = down.Start, Height = down.Length, Left = across.Start, Width = across.Length },
          Math.Max(down.Misfit, across.Misfit));
    }
    return null;
  }

  /// <summary>Whether the picture lies in the client area as `at` says.</summary>
  public static bool Fits(Mat client, Viewport at)
  {
    using var columns = Columns(client, at);
    using var rows = Rows(client, at);
    return PictureScaler.Misfit(columns, Viewport.PictureHeight, at.Top, at.Height) <= GoodMisfit &&
           PictureScaler.Misfit(rows, Viewport.PictureWidth, at.Left, at.Width) <= GoodMisfit;
  }

  private static (int Start, int Length, double Misfit) Best(Mat lines, int size, int start, int length)
  {
    var near = Enumerable.Range(-Around, 2 * Around + 1).ToArray();
    var tried = near.SelectMany(by => near.Select(more => (Start: start + by, Length: length + more)))
      .AsParallel()
      .Select(at => (at.Start, at.Length, Misfit: PictureScaler.Misfit(lines, size, at.Start, at.Length)))
      .ToList();
    var least = tried.Min(one => one.Misfit);
    return tried.Where(one => one.Misfit <= least + SameMisfit)
      .MinBy(one => (Math.Abs(one.Start - start) + Math.Abs(one.Length - length), one.Misfit));
  }

  /// <summary>Single columns from all over the picture, as one narrow image.</summary>
  private static Mat Columns(Mat client, Viewport at)
  {
    using var sample = new Mat(client.Height, Lines, client.Type());
    for (var i = 0; i < Lines; i++)
    {
      using var from = client.Col(Math.Clamp(at.Left + (int)((i + 0.5) / Lines * at.Width), 0, client.Width - 1));
      using var to = sample.Col(i);
      from.CopyTo(to);
    }
    return Wide(sample);
  }

  /// <summary>Single rows from all over the picture, turned to stand as columns.</summary>
  private static Mat Rows(Mat client, Viewport at)
  {
    using var sample = new Mat(Lines, client.Width, client.Type());
    for (var i = 0; i < Lines; i++)
    {
      using var from = client.Row(Math.Clamp(at.Top + (int)((i + 0.5) / Lines * at.Height), 0, client.Height - 1));
      using var to = sample.Row(i);
      from.CopyTo(to);
    }
    using var turned = sample.T().ToMat();
    return Wide(turned);
  }

  private static Mat Wide(Mat sample)
  {
    var wide = new Mat();
    sample.ConvertTo(wide, MatType.CV_32F);
    return wide;
  }
}
