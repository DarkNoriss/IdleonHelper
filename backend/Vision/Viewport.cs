namespace IdleonHelperBackend.Vision;

/// <summary>
/// Where the game's own 960x540 picture lies in the Game window's client area,
/// and how large. The game draws its title bar at the top, then the picture as
/// large as fits below it, 16:9 and centred; the bars beside it hold artwork,
/// not black. It always ends up on whole window pixels, so on a scaled display
/// its width and height are not scaled quite alike: 1188x668, or 934x525.
/// Everything the app knows is in Frame coordinates: the title bar's usual 32
/// pixels, then the picture at its own size.
/// </summary>
public readonly record struct Viewport(
  int ClientWidth, int ClientHeight, int TitleBar, int Left, int Top, int Width, int Height)
{
  public const int PictureWidth = 960;
  public const int PictureHeight = 540;

  /// <summary>The title bar on a Frame, and in the window at 100 % display scaling.</summary>
  public const int FrameTitleBar = 32;
  public const int FrameHeight = FrameTitleBar + PictureHeight;

  /// <summary>Window pixels for one pixel of the game, in the direction with fewer.</summary>
  public double Scale => Math.Min(Width / (double)PictureWidth, Height / (double)PictureHeight);

  /// <summary>The window's pixels are the Frame's: nothing is to be converted.</summary>
  public bool IsFrame =>
    IsExact && ClientWidth == PictureWidth && ClientHeight == FrameHeight && (TitleBar, Left, Top) == (FrameTitleBar, 0, FrameTitleBar);

  /// <summary>The game's pixels stand in the window one for one: they are only to be cut out.</summary>
  public bool IsExact => (Width, Height) == (PictureWidth, PictureHeight);

  /// <summary>The window that the picture fills at its own size, below a title bar of this height.</summary>
  public static Viewport Exact(int titleBar) => Below(PictureWidth, PictureHeight + titleBar, titleBar);

  /// <summary>
  /// By the window's size and the display alone. A picture that does not fill
  /// the window can be a few pixels off from this, as the game rounds more than
  /// once on the way (ViewportFinder measures it).
  /// </summary>
  public static Viewport Expected(int clientWidth, int clientHeight, int dpi) =>
    Below(clientWidth, clientHeight, (int)Math.Round(FrameTitleBar * dpi / 96.0));

  /// <summary>The picture as large as fits below a title bar of this height.</summary>
  public static Viewport Below(int clientWidth, int clientHeight, int titleBar)
  {
    var scale = Math.Min(clientWidth / (double)PictureWidth, (clientHeight - titleBar) / (double)PictureHeight);
    var (width, height) = ((int)Math.Round(PictureWidth * scale), (int)Math.Round(PictureHeight * scale));
    return new Viewport(clientWidth, clientHeight, titleBar,
      (clientWidth - width) / 2, titleBar + (clientHeight - titleBar - height) / 2, width, height);
  }

  /// <summary>
  /// The window pixel that shows a point of the Frame. A point of the title
  /// bar keeps its share of the bar's height.
  /// </summary>
  public (int X, int Y) ToClient(int x, int y)
  {
    if (IsFrame) return (x, y);
    var clientX = Left + (x + 0.5) * Width / PictureWidth;
    var clientY = y < FrameTitleBar
      ? (y + 0.5) * TitleBar / FrameTitleBar
      : Top + (y - FrameTitleBar + 0.5) * Height / PictureHeight;
    return ((int)Math.Floor(clientX), (int)Math.Floor(clientY));
  }
}
