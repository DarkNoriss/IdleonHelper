using IdleonHelperBackend.Protocol;
using OpenCvSharp;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// Reads lines of text off one Frame with glyph masks (ADR 0041, 0081), one in
/// each region: the glyph places are the runs of columns with a fill pixel in
/// the region's rows, so the text may sit anywhere along the line (centred,
/// left- or right-aligned).
/// It knows no game concept; everything it reads by comes on the request.
/// </summary>
public sealed class LineReader
{
  /// <summary>One glyph's mask: Fill pixels must be bright, Dark pixels dark; the rest is ignored. Left is its first fill column.</summary>
  private sealed record Glyph(string Text, int Width, int Height, bool[] Care, bool[] Fill, int Left);

  private readonly List<Glyph> _glyphs;
  private readonly int _fillV;
  private readonly GlyphAcceptDto _accept;

  private LineReader(List<Glyph> glyphs, int fillV, GlyphAcceptDto accept)
  {
    _glyphs = glyphs;
    _fillV = fillV;
    _accept = accept;
  }

  /// <summary>Validates the glyphs and loads their images.</summary>
  public static LineReader Load(List<TextGlyphDto> masks, int fillV, GlyphAcceptDto accept)
  {
    if (masks.Count < 2)
      throw new ProtocolException(ErrorCodes.BadRequest, "a text read needs at least two glyphs");
    var glyphs = new List<Glyph>();
    foreach (var g in masks)
    {
      if (string.IsNullOrEmpty(g.Text))
        throw new ProtocolException(ErrorCodes.BadRequest, "a glyph needs its text");
      using var image = ImageProcessing.LoadImage(g.Image);
      if (image.Empty() || image.Width < 3 || image.Height < 1)
        throw new ProtocolException(ErrorCodes.BadRequest, $"glyph image is unreadable or too small: {g.Image}");
      var care = new bool[image.Width * image.Height];
      var fill = new bool[care.Length];
      var left = int.MaxValue;
      for (var y = 0; y < image.Height; y++)
      for (var x = 0; x < image.Width; x++)
      {
        var v = image.At<byte>(y, x);
        care[y * image.Width + x] = v is 0 or 255;
        fill[y * image.Width + x] = v == 255;
        if (v == 255) left = Math.Min(left, x);
      }
      if (left == int.MaxValue)
        throw new ProtocolException(ErrorCodes.BadRequest, $"glyph image has no fill: {g.Image}");
      glyphs.Add(new Glyph(g.Text, image.Width, image.Height, care, fill, left));
    }
    return new LineReader(glyphs, fillV, accept);
  }

  /// <summary>Reads each region's line on one colour Frame, in the regions' order.</summary>
  public List<(string Text, List<TextPlaceDto> Places)> Read(Mat frame, List<RectDto> regions)
  {
    foreach (var r in regions)
    {
      if (r.Width <= 0 || r.Height <= 0)
        throw new ProtocolException(ErrorCodes.BadRequest, "region needs a positive width and height");
      if (r.X < 0 || r.Y < 0 || r.X + r.Width > frame.Width || r.Y + r.Height > frame.Height)
        throw new ProtocolException(ErrorCodes.BadRequest, $"region {r.X},{r.Y} {r.Width}x{r.Height} is outside the Frame");
    }
    using var hsv = frame.CvtColor(ColorConversionCodes.BGR2HSV);
    hsv.GetArray(out Vec3b[] pixels);
    var (width, height) = (hsv.Width, hsv.Height);
    return regions.Select(r => ReadLine(r, IsFill)).ToList();

    bool IsFill(int x, int y) =>
      x >= 0 && y >= 0 && x < width && y < height && pixels[y * width + x].Item2 >= _fillV;
  }

  private (string Text, List<TextPlaceDto> Places) ReadLine(RectDto r, Func<int, int, bool> isFill)
  {
    var places = new List<TextPlaceDto>();
    var x0 = r.X;
    while (x0 < r.X + r.Width)
    {
      if (!ColumnHasFill(x0))
      {
        x0++;
        continue;
      }
      var x1 = x0;
      while (x1 + 1 < r.X + r.Width && ColumnHasFill(x1 + 1)) x1++;
      places.Add(ReadPlace(x0, x1 - x0 + 1));
      x0 = x1 + 1;
    }
    var text = string.Concat(places.Select(p => p.Text ?? "?"));
    return (text, places);

    bool ColumnHasFill(int x)
    {
      for (var y = r.Y; y < r.Y + r.Height; y++)
        if (isFill(x, y)) return true;
      return false;
    }

    TextPlaceDto ReadPlace(int x, int width)
    {
      var ranked = _glyphs
        .Select(g => (distance: Distance(g, x, r.Y), glyph: g))
        .OrderBy(d => d.distance)
        .ToList();
      var (best, glyph) = ranked[0];
      var nextBest = ranked[1].distance;
      var accepted = best <= _accept.MaxDistance && nextBest - best >= _accept.Margin;
      return new TextPlaceDto(x, width, accepted ? glyph.Text : null, glyph.Text, best, nextBest);
    }

    // Care pixels that disagree with the glyph; a pixel off the Frame reads dark.
    int Distance(Glyph g, int left, int top)
    {
      var gx = left - g.Left;
      var distance = 0;
      for (var y = 0; y < g.Height; y++)
      for (var x = 0; x < g.Width; x++)
      {
        var i = y * g.Width + x;
        if (!g.Care[i]) continue;
        if (isFill(gx + x, top + y) != g.Fill[i]) distance++;
      }
      return distance;
    }
  }
}
