using IdleonHelperBackend.Protocol;
using OpenCvSharp;

namespace IdleonHelperBackend.Utils;

/// <summary>What the place of a name shows next to a kept one.</summary>
internal enum NameSeen
{
  Same,
  Other,

  /// <summary>The place itself is not on the Frame: no bar, or nobody picked on the main menu.</summary>
  None,
}

/// <summary>
/// The name of a character as a picture (#461): which pixels of it are white.
/// The game draws it in the same letters, pixel for pixel, in the bar at the
/// bottom of the window and on the panel at the top right of the main menu, so
/// a name is compared and never read. A picture shows a player's name: it goes
/// to the app and back, and no log line or error may hold it.
/// </summary>
internal sealed class CharacterName
{
  /// <summary>The letters are pure white. Every channel counts, so the blue flashes behind the bar do not.</summary>
  private const int WhiteFrom = 235;

  /// <summary>How far a channel of the bar's edge may be off.</summary>
  private const int EdgeTolerance = 8;

  /// <summary>Where the bar shows the name: left of "HP", above the class.</summary>
  private static readonly Rect Bar = new(4, 511, 136, 17);

  /// <summary>The two rows of the bar's edge, right above the name, in B, G, R.</summary>
  private static readonly (int Y, Vec3b Color)[] BarEdge = [(506, new(0x70, 0x53, 0x18)), (507, new(0xef, 0xc9, 0x00))];

  /// <summary>Where the main menu's panel shows the name: its width inside the frame, above the level.</summary>
  private static readonly Rect Panel = new(757, 219, 184, 17);

  // The panel has a white line on each side of the name, in the same two rows.
  // A long name may reach over them (guess: none was seen), so they never count.
  private const int LineY = 226;
  private const int LineHeight = 2;
  private const int LeftLineEnd = 795;
  private const int RightLineStart = 899;

  /// <summary>The outer ends of both lines, far from any name: they say that the panel is there.</summary>
  private static readonly Rect[] LineEnds = [new(768, LineY, 8, LineHeight), new(919, LineY, 8, LineHeight)];

  private readonly int _width;
  private readonly bool[] _white;

  private CharacterName(int width, bool[] white)
  {
    _width = width;
    _white = white;
  }

  private int Height => _white.Length / _width;

  /// <summary>The name in the bar; null when the Frame shows no bar, or no name in it.</summary>
  public static CharacterName? InBar(Mat frame)
  {
    if (!ShowsBar(frame)) return null;
    var white = White(frame, Bar);
    var on = Enumerable.Range(0, white.Length).Where(i => white[i]).ToList();
    if (on.Count == 0) return null;
    var (left, right) = (on.Min(i => i % Bar.Width), on.Max(i => i % Bar.Width));
    var (top, bottom) = (on[0] / Bar.Width, on[^1] / Bar.Width);
    var width = right - left + 1;
    var cut = new bool[width * (bottom - top + 1)];
    for (var i = 0; i < cut.Length; i++) cut[i] = white[(top + i / width) * Bar.Width + left + i % width];
    return new CharacterName(width, cut);
  }

  /// <summary>Whether the bar shows this very name.</summary>
  public NameSeen CompareInBar(Mat frame) =>
    ShowsBar(frame) ? Compare(White(frame, Bar), Bar, (_, _) => false) : NameSeen.None;

  /// <summary>Whether the main menu's panel shows this very name.</summary>
  public NameSeen CompareInPanel(Mat frame)
  {
    if (!ShowsPanel(frame)) return NameSeen.None;
    return Compare(White(frame, Panel), Panel,
      (x, y) => y is >= LineY and < LineY + LineHeight && x is <= LeftLineEnd or >= RightLineStart);
  }

  /// <summary>
  /// The same name is a place in the area where every white pixel of it is
  /// white, with no other white pixel in the whole area: one more letter, or
  /// one letter less, is another name.
  /// </summary>
  private NameSeen Compare(bool[] area, Rect at, Func<int, int, bool> isLine)
  {
    for (var y0 = 0; y0 <= at.Height - Height; y0++)
    for (var x0 = 0; x0 <= at.Width - _width; x0++)
      if (IsAt(x0, y0)) return NameSeen.Same;
    return NameSeen.Other;

    bool IsAt(int x0, int y0)
    {
      for (var i = 0; i < area.Length; i++)
      {
        var (x, y) = (i % at.Width, i / at.Width);
        var (nx, ny) = (x - x0, y - y0);
        var ours = nx >= 0 && nx < _width && ny >= 0 && ny < Height && _white[ny * _width + nx];
        if (ours != area[i] && (ours || !isLine(at.X + x, at.Y + y))) return false;
      }
      return true;
    }
  }

  /// <summary>With no name to compare: any place that is there shows another one.</summary>
  public static NameSeen AnyInBar(Mat frame) => ShowsBar(frame) ? NameSeen.Other : NameSeen.None;

  /// <inheritdoc cref="AnyInBar"/>
  public static NameSeen AnyInPanel(Mat frame) => ShowsPanel(frame) ? NameSeen.Other : NameSeen.None;

  private static bool ShowsBar(Mat frame) =>
    Holds(frame, Bar) && BarEdge.All(edge =>
      Enumerable.Range(Bar.X, Bar.Width).All(x =>
      {
        var pixel = frame.At<Vec3b>(edge.Y, x);
        return Math.Abs(pixel.Item0 - edge.Color.Item0) <= EdgeTolerance &&
               Math.Abs(pixel.Item1 - edge.Color.Item1) <= EdgeTolerance &&
               Math.Abs(pixel.Item2 - edge.Color.Item2) <= EdgeTolerance;
      }));

  private static bool ShowsPanel(Mat frame) =>
    Holds(frame, Panel) && LineEnds.All(end => White(frame, end).All(white => white));

  private static bool Holds(Mat frame, Rect area) => area.Right <= frame.Width && area.Bottom <= frame.Height;

  private static bool[] White(Mat frame, Rect area)
  {
    var white = new bool[area.Width * area.Height];
    for (var i = 0; i < white.Length; i++)
    {
      var pixel = frame.At<Vec3b>(area.Y + i / area.Width, area.X + i % area.Width);
      white[i] = Math.Min(pixel.Item0, Math.Min(pixel.Item1, pixel.Item2)) >= WhiteFrom;
    }
    return white;
  }

  /// <summary>As the app keeps it: the width, then one bit a pixel, row by row, in base 64.</summary>
  public string Encode()
  {
    var bytes = new byte[2 + (_white.Length + 7) / 8];
    bytes[0] = (byte)_width;
    bytes[1] = (byte)Height;
    for (var i = 0; i < _white.Length; i++)
      if (_white[i]) bytes[2 + i / 8] |= (byte)(1 << (i % 8));
    return Convert.ToBase64String(bytes);
  }

  public static CharacterName Decode(string text)
  {
    var bytes = new byte[text.Length];
    if (Convert.TryFromBase64String(text, bytes, out var length) && length > 2)
    {
      var (width, height) = (bytes[0], bytes[1]);
      if (width > 0 && height > 0 && length == 2 + (width * height + 7) / 8)
      {
        var white = new bool[width * height];
        for (var i = 0; i < white.Length; i++) white[i] = (bytes[2 + i / 8] & (1 << (i % 8))) != 0;
        if (white.Contains(true)) return new CharacterName(width, white);
      }
    }
    // Without the text: it may show a name.
    throw new ProtocolException(ErrorCodes.BadRequest, "name is no kept picture of a name");
  }
}
