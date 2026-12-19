using IdleonHelperBackend.Protocol;
using OpenCvSharp;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// Reads right-aligned number labels off a Frame with digit glyph masks
/// (ADR 0008): per position the number read, the colour at a sample point and
/// the bright pixels in a region. It knows no game concept; everything it
/// reads by comes on the request.
/// </summary>
public sealed class LabelReader
{
  /// <summary>One glyph's mask: Fill pixels must be bright, Dark pixels dark; the rest is ignored.</summary>
  private sealed record Glyph(int Value, int Width, int Height, bool[] Care, bool[] Fill);

  private readonly List<Glyph> _glyphs;
  private readonly LabelRuleDto _rule;
  private readonly PointDto _sample;
  private readonly SlotRegionDto _region;

  private LabelReader(List<Glyph> glyphs, LabelRuleDto rule, PointDto sample, SlotRegionDto region)
  {
    _glyphs = glyphs;
    _rule = rule;
    _sample = sample;
    _region = region;
  }

  /// <summary>Validates the request's rule and loads its glyph images.</summary>
  public static LabelReader Load(ReadSlotsArgs a)
  {
    var rule = a.Label;
    if (rule.Glyphs.Count < 2)
      throw new ProtocolException(ErrorCodes.BadRequest, "readSlots needs at least two glyphs");
    if (rule.MaxGlyphs < 1)
      throw new ProtocolException(ErrorCodes.BadRequest, "maxGlyphs must be at least 1");
    if (a.Region.Width <= 0 || a.Region.Height <= 0)
      throw new ProtocolException(ErrorCodes.BadRequest, "region needs a positive width and height");
    var glyphs = new List<Glyph>();
    foreach (var g in rule.Glyphs)
    {
      if (g.Value is < 0 or > 9)
        throw new ProtocolException(ErrorCodes.BadRequest, $"glyph value {g.Value} is not a digit");
      using var image = ImageProcessing.LoadImage(g.Image);
      if (image.Empty() || image.Width < 3 || image.Height < 3)
        throw new ProtocolException(ErrorCodes.BadRequest, $"glyph image is unreadable or too small: {g.Image}");
      var care = new bool[image.Width * image.Height];
      var fill = new bool[care.Length];
      for (var y = 0; y < image.Height; y++)
      for (var x = 0; x < image.Width; x++)
      {
        var v = image.At<byte>(y, x);
        care[y * image.Width + x] = v is 0 or 255;
        fill[y * image.Width + x] = v == 255;
      }
      glyphs.Add(new Glyph(g.Value, image.Width, image.Height, care, fill));
    }
    return new LabelReader(glyphs, rule, a.Sample, a.Region);
  }

  /// <summary>Reads every position on one colour Frame.</summary>
  public List<SlotReadDto> Read(Mat frame, IReadOnlyList<PointDto> positions)
  {
    using var hsv = frame.CvtColor(ColorConversionCodes.BGR2HSV);
    hsv.GetArray(out Vec3b[] pixels);
    var view = new HsvView(pixels, hsv.Width, hsv.Height);
    return positions.Select(p => ReadOne(view, p)).ToList();
  }

  private readonly record struct HsvView(Vec3b[] Pixels, int Width, int Height)
  {
    public bool Inside(int x, int y) => x >= 0 && y >= 0 && x < Width && y < Height;
    public Vec3b At(int x, int y) => Pixels[y * Width + x];
  }

  private SlotReadDto ReadOne(HsvView view, PointDto p)
  {
    var (value, best, nextBest, nearest) = ReadLabel(view, p);

    var sx = p.X + _sample.X;
    var sy = p.Y + _sample.Y;
    if (!view.Inside(sx, sy))
      throw new ProtocolException(ErrorCodes.BadRequest, $"sample point {sx},{sy} is outside the Frame");
    var s = view.At(sx, sy);

    var bright = 0;
    // FNV-1a over the region offsets of the bright pixels: which pixels, not how many.
    var mask = 0u;
    var x0 = p.X - _region.Width / 2;
    var y0 = p.Y - _region.Height / 2;
    for (var y = Math.Max(0, y0); y < Math.Min(view.Height, y0 + _region.Height); y++)
    for (var x = Math.Max(0, x0); x < Math.Min(view.Width, x0 + _region.Width); x++)
      if (view.At(x, y).Item2 >= _region.BrightV)
      {
        bright++;
        mask = (mask == 0 ? 2166136261u : mask) ^ (uint)((y - y0) * _region.Width + (x - x0));
        mask *= 16777619u;
      }

    return new SlotReadDto(value, best, nextBest, nearest, new HsvDto(s.Item0, s.Item1, s.Item2), bright,
      unchecked((int)mask));
  }

  /// <summary>
  /// Parses the label from its right edge: the right-most glyph place, then
  /// each place to its left while a glyph is accepted there.
  /// </summary>
  private (int? value, int best, int nextBest, int nearest) ReadLabel(HsvView view, PointDto p)
  {
    var right = p.X + _rule.Anchor.X;
    var top = p.Y + _rule.Anchor.Y;
    var ranked = Rank(view, right, top);
    var (best, first) = ranked[0];
    var nextBest = ranked[1].distance;
    if (best > _rule.Last.MaxDistance) return (null, best, nextBest, first.Value);

    var value = first.Value;
    var place = 10;
    right -= first.Width - 2 + _rule.Gap;
    for (var i = 1; i < _rule.MaxGlyphs; i++)
    {
      var more = Rank(view, right, top);
      var (distance, glyph) = more[0];
      if (distance > _rule.More.MaxDistance || more[1].distance - distance < _rule.More.Margin || glyph.Value == 0)
        break;
      value += glyph.Value * place;
      place *= 10;
      right -= glyph.Width - 2 + _rule.Gap;
    }
    return (value, best, nextBest, first.Value);
  }

  /// <summary>Every glyph's distance with its last fill column at `right` and first fill row at `top`, best first.</summary>
  private List<(int distance, Glyph glyph)> Rank(HsvView view, int right, int top) =>
    _glyphs.Select(g => (Distance(view, g, right, top), g)).OrderBy(r => r.Item1).ToList();

  /// <summary>Care pixels that disagree with the glyph; a care pixel off the Frame always does.</summary>
  private int Distance(HsvView view, Glyph g, int right, int top)
  {
    var x0 = right - (g.Width - 2);
    var y0 = top - 1;
    var distance = 0;
    for (var y = 0; y < g.Height; y++)
    for (var x = 0; x < g.Width; x++)
    {
      var i = y * g.Width + x;
      if (!g.Care[i]) continue;
      var fx = x0 + x;
      var fy = y0 + y;
      var isFill = view.Inside(fx, fy) && view.At(fx, fy).Item2 >= _rule.FillV;
      if (isFill != g.Fill[i]) distance++;
    }
    return distance;
  }
}
