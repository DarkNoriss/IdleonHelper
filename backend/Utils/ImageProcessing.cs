using System.Runtime.Versioning;
using OpenCvSharp;
using Point = System.Drawing.Point;

namespace IdleonHelperBackend.Utils;

[SupportedOSPlatform("windows10.0.19041.0")]
public static class ImageProcessing
{
  public record Match(
    Point Point,
    double Similarity
  );

  public static Mat LoadImage(string imagePath)
  {
    if (!File.Exists(imagePath))
    {
      throw new FileNotFoundException($"Image file not found: {imagePath}", imagePath);
    }

    return Cv2.ImRead(imagePath, ImreadModes.Grayscale);
  }


  /// <summary>
  /// Matches a template on a filtered Frame. With a region, only Sightings
  /// whose centre lies inside it (inclusive) count, and the Frame is cropped to
  /// the region plus half the template on each side before matching, so the
  /// answer is the same as matching everything and filtering, only cheaper.
  /// Returns every position at or above the threshold and the best score seen.
  /// </summary>
  public static (List<Match> matches, double best) MatchInRegion(
    Mat view,
    Mat template,
    RegionRect? region,
    double threshold,
    CancellationToken ct
  )
  {
    ct.ThrowIfCancellationRequested();

    if (template.Empty())
    {
      throw new ArgumentException("Template image is empty or unreadable");
    }

    var halfWidth = template.Width / 2;
    var halfHeight = template.Height / 2;

    var crop = new Rect(0, 0, view.Width, view.Height);
    if (region != null)
    {
      var x0 = Math.Clamp(region.X - halfWidth, 0, view.Width);
      var y0 = Math.Clamp(region.Y - halfHeight, 0, view.Height);
      var x1 = Math.Clamp(region.X + region.Width - halfWidth + template.Width, 0, view.Width);
      var y1 = Math.Clamp(region.Y + region.Height - halfHeight + template.Height, 0, view.Height);
      crop = new Rect(x0, y0, Math.Max(0, x1 - x0), Math.Max(0, y1 - y0));
    }

    if (crop.Width < template.Width || crop.Height < template.Height)
    {
      return ([], 0);
    }

    using var area = new Mat(view, crop);
    using var result = new Mat();
    Cv2.MatchTemplate(area, template, result, TemplateMatchModes.CCoeffNormed);
    Cv2.MinMaxLoc(result, out _, out var best, out _, out _);

    using var binary = new Mat();
    Cv2.Threshold(result, binary, threshold, 1.0, ThresholdTypes.Binary);
    using var hits = new Mat();
    Cv2.FindNonZero(binary, hits);

    List<Match> matches = [];
    for (var i = 0; i < hits.Rows; i++)
    {
      ct.ThrowIfCancellationRequested();

      var at = hits.At<Point>(i);
      var centre = new Point(crop.X + at.X + halfWidth, crop.Y + at.Y + halfHeight);
      if (region != null && (centre.X < region.X || centre.X > region.X + region.Width ||
                             centre.Y < region.Y || centre.Y > region.Y + region.Height))
      {
        continue;
      }

      matches.Add(new Match(centre, result.At<float>(at.Y, at.X)));
    }

    return (matches, best);
  }

  /// <summary>Saves the Frame with each Sighting (and the region) drawn on it; returns the path.</summary>
  public static string SaveAnnotated(Mat frame, Size templateSize, List<Match> matches, RegionRect? region, string name)
  {
    using var annotated = frame.Channels() == 4
      ? frame.CvtColor(ColorConversionCodes.BGRA2BGR)
      : frame.Clone();

    if (region != null)
    {
      Cv2.Rectangle(annotated, new Rect(region.X, region.Y, region.Width, region.Height), new Scalar(255, 0, 0), 1);
    }

    for (var i = 0; i < matches.Count; i++)
    {
      var p = matches[i].Point;
      var x = Math.Clamp(p.X - templateSize.Width / 2, 0, Math.Max(0, annotated.Width - templateSize.Width));
      var y = Math.Clamp(p.Y - templateSize.Height / 2, 0, Math.Max(0, annotated.Height - templateSize.Height));
      Cv2.Rectangle(annotated, new Rect(x, y, templateSize.Width, templateSize.Height), new Scalar(0, 0, 255), 2);
      Cv2.PutText(annotated, $"{i} {matches[i].Similarity:P1}", new OpenCvSharp.Point(x, Math.Max(10, y - 4)),
        HersheyFonts.HersheySimplex, 0.4, new Scalar(0, 255, 0));
    }

    var dir = Path.Combine(AppContext.BaseDirectory, "debug");
    Directory.CreateDirectory(dir);
    var safeName = string.Concat(name.Select(c => char.IsLetterOrDigit(c) || c is '-' or '_' ? c : '_'));
    var path = Path.Combine(dir, $"annotated-{safeName}-{DateTime.UtcNow:yyyyMMdd-HHmmssfff}.png");
    Cv2.ImWrite(path, annotated);
    return path;
  }

  public record RegionRect(
    int X,
    int Y,
    int Width,
    int Height
  );

  public record HsvColor(
    int H,
    int S,
    int V
  );

  public record RegionResult(
    int RegionIndex,
    string? MatchedTemplate,
    double Similarity,
    int NonZeroPixels,
    string? DebugImagePath
  );

  public static List<RegionResult> ReadRegions(
    Mat colorScreenshot,
    List<RegionRect> regions,
    HsvColor hsvLower,
    HsvColor hsvUpper,
    List<string> templatePaths,
    double threshold,
    bool debug,
    CancellationToken ct
  )
  {
    ct.ThrowIfCancellationRequested();

    var results = new List<RegionResult>();

    var templates = new List<(string name, Mat mat)>();
    foreach (var path in templatePaths)
    {
      if (!File.Exists(path)) continue;
      var template = LoadImage(path);
      var name = Path.GetFileNameWithoutExtension(path);
      templates.Add((name, template));
    }

    var debugDir = debug ? Path.Combine(AppContext.BaseDirectory, "debug-regions") : null;
    if (debug && debugDir != null)
    {
      Directory.CreateDirectory(debugDir);
    }

    try
    {
      using var hsvImage = new Mat();
      Cv2.CvtColor(colorScreenshot, hsvImage, ColorConversionCodes.BGR2HSV);

      var lowerScalar = new Scalar(hsvLower.H, hsvLower.S, hsvLower.V);
      var upperScalar = new Scalar(hsvUpper.H, hsvUpper.S, hsvUpper.V);
      for (var i = 0; i < regions.Count; i++)
      {
        ct.ThrowIfCancellationRequested();

        var region = regions[i];

        var roiX = Math.Clamp(region.X, 0, colorScreenshot.Width - 1);
        var roiY = Math.Clamp(region.Y, 0, colorScreenshot.Height - 1);
        var roiW = Math.Min(region.Width, colorScreenshot.Width - roiX);
        var roiH = Math.Min(region.Height, colorScreenshot.Height - roiY);

        if (roiW <= 0 || roiH <= 0)
        {
          results.Add(new RegionResult(i, null, 0, 0, null));
          continue;
        }

        var roiRect = new Rect(roiX, roiY, roiW, roiH);

        using var hsvRoi = new Mat(hsvImage, roiRect);
        using var mask = new Mat();
        Cv2.InRange(hsvRoi, lowerScalar, upperScalar, mask);

        var nonZeroCount = Cv2.CountNonZero(mask);
        if (nonZeroCount < 10)
        {
          results.Add(new RegionResult(i, null, 0, nonZeroCount, null));
          continue;
        }

        using var colorRoi = new Mat(colorScreenshot, roiRect);
        using var masked = new Mat();
        colorRoi.CopyTo(masked, mask);

        using var grayRoi = new Mat();
        Cv2.CvtColor(masked, grayRoi, ColorConversionCodes.BGR2GRAY);

        using var binaryRoi = new Mat();
        Cv2.Threshold(grayRoi, binaryRoi, 1, 255, ThresholdTypes.Binary);

        string? debugImagePath = null;
        if (debug && debugDir != null)
        {
          var rawRoiPath = Path.Combine(debugDir, $"roi-{i}-raw.png");
          var filteredPath = Path.Combine(debugDir, $"roi-{i}-filtered.png");
          using var rawColorRoi = new Mat(colorScreenshot, roiRect);
          Cv2.ImWrite(rawRoiPath, rawColorRoi);
          Cv2.ImWrite(filteredPath, binaryRoi);
          debugImagePath = filteredPath;
        }

        string? bestMatch = null;
        var bestSimilarity = 0.0;

        foreach (var (name, template) in templates)
        {
          if (binaryRoi.Width < template.Width || binaryRoi.Height < template.Height)
            continue;

          using var result = new Mat();
          Cv2.MatchTemplate(binaryRoi, template, result, TemplateMatchModes.CCoeffNormed);
          Cv2.MinMaxLoc(result, out _, out var maxVal, out _, out _);

          if (maxVal > bestSimilarity)
          {
            bestSimilarity = maxVal;
            bestMatch = name;
          }
        }

        results.Add(new RegionResult(
          i,
          bestSimilarity >= threshold ? bestMatch : null,
          bestSimilarity,
          nonZeroCount,
          debugImagePath
        ));
      }
    }
    finally
    {
      foreach (var (_, mat) in templates)
      {
        mat.Dispose();
      }
    }

    return results;
  }

  internal static Mat BuildHsvMask(Mat colorScreenshot, HsvColor hsvLower, HsvColor hsvUpper)
  {
    var hsvImage = new Mat();
    try
    {
      Cv2.CvtColor(colorScreenshot, hsvImage, ColorConversionCodes.BGR2HSV);
      var lowerScalar = new Scalar(hsvLower.H, hsvLower.S, hsvLower.V);
      var upperScalar = new Scalar(hsvUpper.H, hsvUpper.S, hsvUpper.V);
      var mask = new Mat();
      Cv2.InRange(hsvImage, lowerScalar, upperScalar, mask);
      return mask;
    }
    finally
    {
      hsvImage.Dispose();
    }
  }
}

