using System.Diagnostics;
using System.Runtime.Versioning;
using IdleonHelperBackend.Protocol;
using IdleonHelperBackend.Utils;
using OpenCvSharp;
using Point = System.Drawing.Point;

namespace IdleonHelperBackend.Game;

/// <summary>
/// The Game's operations on the Game window. Looks take one Frame and match
/// every Target on it; waits poll here, never in the caller. Input steps run
/// one at a time through the input lane: the Dispatcher takes an input op's
/// ticket as it reads the request, and clickWhenSeen takes one once it has seen.
/// </summary>
[SupportedOSPlatform("windows10.0.19041.0")]
internal static class GameOps
{
  public static readonly InputLane Lane = new();

  /// <summary>Every fresh Frame of the Game window comes from here. Ops that take none never wait for it.</summary>
  private static readonly Frames LiveFrames = new(
    ct => WindowCapture.Capture(LiveGame.Require(), ct),
    new StillPicture(TimeProvider.System, still => Output.Event(Output.PictureStillLine(still.Frame, ToUnixMs(still.Since)))));

  /// <summary>How long resizeWindow keeps the window larger: a black window's picture came within 0.2 s (#458).</summary>
  private static readonly TimeSpan ResizeHold = TimeSpan.FromMilliseconds(300);

  /// <summary>Ops that move the mouse or press keys; they run in the input lane.</summary>
  public static bool IsInput(string op) => op is "click" or "clickAll" or "drag" or "dragFor" or "scroll" or "hover" or "key";

  /// <summary>Runs one op; an input op's caller already holds its place in the input lane.</summary>
  public static Task<object?> Run(string op, object args, CancellationToken ct) => (op, args) switch
  {
    ("look", LookArgs a) => Box(Look(a.Targets, a.Debug, a.SaveFrameTo, a.Frame, ct)),
    ("waitFor", WaitForArgs a) => Box(WaitFor(a.Targets, a.TimeoutMs, a.IntervalMs, a.Debug, a.SaveFrameTo, ct)),
    ("classify", ClassifyArgs a) => Box(Classify(a, ct)),
    ("clickWhenSeen", ClickWhenSeenArgs a) => Box(ClickWhenSeen(a, ct)),
    ("snapshot", SnapshotArgs a) => Box(Snapshot(a, ct)),
    ("template", TemplateArgs a) => Box(Template(a, ct)),
    ("readSlots", ReadSlotsArgs a) => Box(ReadSlots(a, ct)),
    ("readText", ReadTextArgs a) => Box(ReadText(a, ct)),
    ("readTexts", ReadTextsArgs a) => Box(ReadTexts(a, ct)),
    ("sessionLocked", SessionLockedArgs) => Task.FromResult<object?>(new SessionLockedResult(Session.IsLocked())),
    ("stillPicture", StillPictureArgs) => Box(LookAtStillPicture(ct)),
    ("keepName", KeepNameArgs a) => Box(KeepName(a, ct)),
    ("compareName", CompareNameArgs a) => Box(CompareName(a, ct)),
    ("resizeWindow", ResizeWindowArgs) => ResizeWindow(ct),
    ("closeGame", CloseGameArgs a) => Box(CloseGame(a, ct)),
    ("startGame", StartGameArgs) => Box(StartGame(ct)),
    ("click", ClickArgs a) => Input(c => MouseSimulator.Click(ToPoint(a.Point), c, a.Times, a.Interval, a.HoldTime), ct),
    ("clickAll", ClickAllArgs a) => Input(async c =>
    {
      foreach (var point in a.Points)
        await MouseSimulator.Click(ToPoint(point), c, 1, a.Interval, a.HoldTime);
    }, ct),
    ("drag", DragArgs a) => Input(c => MouseSimulator.Drag(ToPoint(a.Start), ToPoint(a.End), c, a.Interval, a.StepSize, a.StepDelay, a.HoldTime, a.Instant), ct),
    ("dragFor", DragForArgs a) => Input(c => MouseSimulator.DragFor(ToPoint(a.Start), ToPoint(a.End), a.DurationMs, c, a.StepSize, a.StepDelay, a.HoldTime), ct),
    ("scroll", ScrollArgs a) => Input(c => MouseSimulator.Scroll(ToPoint(a.Point), a.Delta, a.Times, c, a.Interval), ct),
    ("hover", HoverArgs a) => Input(c => MouseSimulator.Hover(ToPoint(a.Point), c), ct),
    ("key", KeyArgs a) => Input(c => KeyboardSimulator.KeyPress(a.Key, c, a.HoldTime), ct),
    _ => throw new ProtocolException(ErrorCodes.BadRequest, $"Unknown op: {op}"),
  };

  private static async Task<object?> Box<T>(Task<T> task) => await task;

  private static Point ToPoint(PointDto p) => new(p.X, p.Y);

  private static async Task<object?> Input(Func<CancellationToken, Task> step, CancellationToken ct)
  {
    await step(ct);
    return null;
  }

  private static async Task<Mat> CaptureFrame(CancellationToken ct) => (await LiveFrames.Take(ct)).Image;

  private static long ToUnixMs(DateTimeOffset time) => time.ToUnixTimeMilliseconds();

  /// <summary>A fresh Frame's hash, since when the picture is the same, and which start of the game shows it.</summary>
  private static async Task<StillPictureResult> LookAtStillPicture(CancellationToken ct)
  {
    var frame = await LiveFrames.Take(ct);
    frame.Image.Dispose();
    var process = GameProcess.Of(frame.ProcessId);
    return new StillPictureResult(
      frame.Still.Frame, ToUnixMs(frame.Still.Since), new GameProcessDto(process.Id, ToUnixMs(process.StartedAt)));
  }

  private static async Task<KeepNameResult> KeepName(KeepNameArgs a, CancellationToken ct)
  {
    using var frame = await SourceFrame(a.Frame, ct);
    return new KeepNameResult(CharacterName.InBar(frame)?.Encode());
  }

  private static async Task<CompareNameResult> CompareName(CompareNameArgs a, CancellationToken ct)
  {
    if (a.Place is not ("bar" or "panel"))
      throw new ProtocolException(ErrorCodes.BadRequest, $"place must be bar or panel: {a.Place}");
    var name = a.Name is null ? null : CharacterName.Decode(a.Name);
    using var frame = await SourceFrame(a.Frame, ct);
    var seen = a.Place == "bar"
      ? name?.CompareInBar(frame) ?? CharacterName.AnyInBar(frame)
      : name?.CompareInPanel(frame) ?? CharacterName.AnyInPanel(frame);
    return new CompareNameResult(seen.ToString().ToLowerInvariant());
  }

  private static async Task<object?> ResizeWindow(CancellationToken ct)
  {
    var window = LiveGame.Require();
    await LiveFrames.Between(() => window.Resize(ResizeHold, ct), ct);
    return null;
  }

  /// <summary>Closes the Frozen game of a proof, after a last look of its own (GameCloser).</summary>
  private static async Task<CloseGameResult> CloseGame(CloseGameArgs a, CancellationToken ct)
  {
    var seat = LiveGame.RequireSeat();
    var closer = new GameCloser(seat.Window, seat.Processes, seat.Steam, async c =>
    {
      var frame = await LiveFrames.Take(c);
      frame.Image.Dispose();
      return (frame.Still.Frame, frame.ProcessId);
    }, CloseLimits.Live);
    var proven = new GameProcess(a.Process.Id, DateTimeOffset.FromUnixTimeMilliseconds(a.Process.StartedAt));
    var closed = await closer.Close(proven, a.Frame, ct);
    return new CloseGameResult(
      ToMs(closed.AskTime), closed.ForceTime is { } force ? ToMs(force) : null, closed.ForcedChildren,
      ToMs(closed.SteamTime), closed.SteamStillCounts);
  }

  /// <summary>Starts the game through Steam and answers when its window is there (GameStarter).</summary>
  private static async Task<StartGameResult> StartGame(CancellationToken ct)
  {
    var seat = LiveGame.RequireSeat();
    var connected = Session.IsConnected();
    var starter = new GameStarter(seat.Window, seat.Processes, seat.Steam, StartLimits.Live, TimeProvider.System);
    var started = await starter.Start(ct);
    return new StartGameResult(
      new GameProcessDto(started.Process.Id, ToUnixMs(started.Process.StartedAt)),
      ToMs(started.ProcessTime), ToMs(started.WindowTime), started.SteamWasRunning, started.SteamUpdated, connected);
  }

  private static int ToMs(TimeSpan time) => (int)time.TotalMilliseconds;

  /// <summary>
  /// The Frame a read works on: the saved Frame file when one is named (dev
  /// tooling, ADR 0006), else a fresh capture of the Game window.
  /// </summary>
  private static async Task<Mat> SourceFrame(string? frameFile, CancellationToken ct)
  {
    if (frameFile == null) return await CaptureFrame(ct);
    if (!Path.IsPathFullyQualified(frameFile))
      throw new ProtocolException(ErrorCodes.BadRequest, $"frame must be an absolute path: {frameFile}");
    if (!File.Exists(frameFile))
      throw new FileNotFoundException($"Frame file not found: {frameFile}", frameFile);
    var frame = Cv2.ImRead(frameFile, ImreadModes.Color);
    if (!frame.Empty()) return frame;
    frame.Dispose();
    throw new ProtocolException(ErrorCodes.BadRequest, $"frame is not a readable image: {frameFile}");
  }

  private static async Task<LookResult> Look(
    Dictionary<string, TargetDto> targets, bool debug, string? saveFrameTo, string? frameFile, CancellationToken ct)
  {
    using var templates = Templates.Load(targets);
    using var frame = await SourceFrame(frameFile, ct);
    SaveFrame(frame, saveFrameTo);
    return Match(frame, targets, templates, debug, ct);
  }

  private static async Task<LookResult> WaitFor(
    Dictionary<string, TargetDto> targets, int timeoutMs, int intervalMs, bool debug, string? saveFrameTo,
    CancellationToken ct)
  {
    using var templates = Templates.Load(targets);
    var stopwatch = Stopwatch.StartNew();
    while (true)
    {
      ct.ThrowIfCancellationRequested();
      var last = stopwatch.ElapsedMilliseconds + intervalMs >= timeoutMs;
      using var frame = await CaptureFrame(ct);
      var result = Match(frame, targets, templates, false, ct);
      var seen = result.Sightings.Values.Any(s => s.Count > 0);
      // Debug and recorded Frames are saved for the final look only, seen or not.
      if (seen || last)
      {
        SaveFrame(frame, saveFrameTo);
        return debug ? Match(frame, targets, templates, true, ct) : result;
      }
      await Task.Delay(Math.Max(intervalMs, 1), ct);
    }
  }

  private static async Task<ClickWhenSeenResult> ClickWhenSeen(ClickWhenSeenArgs a, CancellationToken ct)
  {
    var targets = new Dictionary<string, TargetDto> { ["target"] = a.Target };
    var result = await WaitFor(targets, a.TimeoutMs, a.IntervalMs, a.Debug, a.SaveFrameTo, ct);
    var debugPath = result.DebugPaths?.GetValueOrDefault("target");
    var first = result.Sightings["target"].FirstOrDefault();
    if (first == null) return new ClickWhenSeenResult(null, debugPath);

    var ticket = Lane.Take();
    try
    {
      await ticket.WaitAsync(ct);
      await MouseSimulator.Click(ToPoint(first.Point), ct, a.Click.Times, a.Click.Interval, a.Click.HoldTime);
    }
    finally
    {
      ticket.Release();
    }
    return new ClickWhenSeenResult(first, debugPath);
  }

  private static async Task<ClassifyResult> Classify(ClassifyArgs a, CancellationToken ct)
  {
    var (lower, upper) = HsvBounds(a.Matcher);
    using var frame = await SourceFrame(a.Frame, ct);
    SaveFrame(frame, a.SaveFrameTo);
    var results = ImageProcessing.ReadRegions(
      frame,
      a.Regions.Select(r => new ImageProcessing.RegionRect(r.X, r.Y, r.Width, r.Height)).ToList(),
      lower,
      upper,
      a.Templates,
      a.Threshold,
      a.Debug,
      ct);
    return new ClassifyResult(results
      .Select(r => new ClassificationDto(r.MatchedTemplate, r.Similarity, r.NonZeroPixels, r.DebugImagePath))
      .ToList());
  }

  /// <summary>
  /// Reads every position on one Frame (ADR 0008). With until, polls Frames
  /// like waitFor and answers the first read where a watched position differs
  /// from the previous read (its number, or whether its region has bright
  /// pixels; with compare "pixels", which pixels are bright), or the last read
  /// with timedOut. A Frame file never changes, so
  /// it is read once.
  /// </summary>
  private static async Task<ReadSlotsResult> ReadSlots(ReadSlotsArgs a, CancellationToken ct)
  {
    var reader = LabelReader.Load(a);
    var until = a.Until;
    if (until != null)
    {
      if (until.Previous.Count != a.Positions.Count)
        throw new ProtocolException(ErrorCodes.BadRequest,
          $"until.previous has {until.Previous.Count} reads for {a.Positions.Count} positions");
      if (until.Watch.Any(i => i < 0 || i >= a.Positions.Count))
        throw new ProtocolException(ErrorCodes.BadRequest, "until.watch names a position that is not requested");
      if (until.Compare is not (null or "label" or "pixels"))
        throw new ProtocolException(ErrorCodes.BadRequest, $"until.compare must be label or pixels: {until.Compare}");
    }

    var stopwatch = Stopwatch.StartNew();
    while (true)
    {
      ct.ThrowIfCancellationRequested();
      using var frame = await SourceFrame(a.Frame, ct);
      var slots = reader.Read(frame, a.Positions);
      var changed = until == null ||
                    until.Watch.Any(i => Differs(until.Previous[i], slots[i], until.Compare == "pixels"));
      var last = until == null || a.Frame != null ||
                 stopwatch.ElapsedMilliseconds + until.IntervalMs >= until.TimeoutMs;
      if (changed || last)
      {
        SaveFrame(frame, a.SaveFrameTo);
        return new ReadSlotsResult(slots, !changed, Frames.Hash(frame));
      }
      await Task.Delay(Math.Max(until!.IntervalMs, 1), ct);
    }
  }

  /// <summary>Reads one line of text on one Frame (ADR 0041).</summary>
  private static async Task<ReadTextResult> ReadText(ReadTextArgs a, CancellationToken ct)
  {
    var reader = LineReader.Load(a.Glyphs, a.FillV, a.Accept);
    using var frame = await SourceFrame(a.Frame, ct);
    var (text, places) = reader.Read(frame, [a.Region])[0];
    SaveFrame(frame, a.SaveFrameTo);
    return new ReadTextResult(text, places, Frames.Hash(frame));
  }

  /// <summary>Reads many regions, all on one Frame (ADR 0081).</summary>
  private static async Task<ReadTextsResult> ReadTexts(ReadTextsArgs a, CancellationToken ct)
  {
    var reader = LineReader.Load(a.Glyphs, a.FillV, a.Accept);
    using var frame = await SourceFrame(a.Frame, ct);
    var texts = reader.Read(frame, a.Regions).Select(line => line.Text).ToList();
    SaveFrame(frame, a.SaveFrameTo);
    return new ReadTextsResult(texts, Frames.Hash(frame));
  }

  private static bool Differs(SlotReadDto before, SlotReadDto now, bool pixels) =>
    pixels
      ? before.Mask != now.Mask
      : before.Value != now.Value || (before.Bright > 0) != (now.Bright > 0);

  private static async Task<SnapshotResult> Snapshot(SnapshotArgs a, CancellationToken ct)
  {
    using var frame = await SourceFrame(a.Frame, ct);
    using var image = Filter(frame, a.Matcher);
    return new SnapshotResult(WriteSnapshot(image, a.Matcher?.Kind ?? "color"));
  }

  /// <summary>Writes an image into the snapshots folder; returns its path.</summary>
  private static string WriteSnapshot(Mat image, string kind)
  {
    var dir = Path.Combine(AppContext.BaseDirectory, "frames");
    Directory.CreateDirectory(dir);
    var path = Path.Combine(dir, $"{kind}-{DateTime.UtcNow:yyyyMMdd-HHmmssfff}.png");
    Cv2.ImWrite(path, image);
    return path;
  }

  /// <summary>The self-check look keeps Sightings at or above this score.</summary>
  private const double TemplateCheckThreshold = 0.9;

  /// <summary>The self-check look answers at most this many Sightings.</summary>
  private const int TemplateCheckSightings = 10;

  /// <summary>
  /// Cuts a template out of a Frame (dev tooling, ADR 0006): the region,
  /// filtered through the matcher when given, is written as a PNG; then the new
  /// template is looked for on the same Frame, which should score about 1.
  /// </summary>
  private static async Task<TemplateResult> Template(TemplateArgs a, CancellationToken ct)
  {
    if (!Path.IsPathFullyQualified(a.SaveTo))
      throw new ProtocolException(ErrorCodes.BadRequest, $"saveTo must be an absolute path: {a.SaveTo}");
    if (!a.SaveTo.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
      throw new ProtocolException(ErrorCodes.BadRequest, $"saveTo must be a .png file: {a.SaveTo}");
    if (File.Exists(a.SaveTo) && !a.Overwrite)
      throw new ProtocolException(ErrorCodes.BadRequest, $"{a.SaveTo} already exists; pass overwrite to replace it");
    var matcher = a.Matcher ?? new MatcherDto("gray");
    if (matcher.Kind is not ("gray" or "hsv"))
      throw new ProtocolException(ErrorCodes.BadRequest, $"Unknown matcher: {matcher.Kind}");

    using var frame = await SourceFrame(a.Frame, ct);
    var r = a.Region;
    if (r.Width <= 0 || r.Height <= 0 || r.X < 0 || r.Y < 0 || r.X + r.Width > frame.Width ||
        r.Y + r.Height > frame.Height)
      throw new ProtocolException(ErrorCodes.BadRequest,
        $"region {r.X},{r.Y} {r.Width}x{r.Height} is not inside the {frame.Width}x{frame.Height} Frame");
    var source = a.Frame ?? WriteSnapshot(frame, "color");

    using (var view = Filter(frame, a.Matcher))
    using (var crop = new Mat(view, new Rect(r.X, r.Y, r.Width, r.Height)))
    {
      var dir = Path.GetDirectoryName(a.SaveTo);
      if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
      if (!Cv2.ImWrite(a.SaveTo, crop))
        throw new ProtocolException(ErrorCodes.Internal, $"could not write {a.SaveTo}");
    }

    var targets = new Dictionary<string, TargetDto>
    {
      ["template"] = new(a.SaveTo, matcher, null, TemplateCheckThreshold),
    };
    using var templates = Templates.Load(targets);
    var look = Match(frame, targets, templates, false, ct);
    var sightings = look.Sightings["template"]
      .OrderByDescending(s => s.Score)
      .Take(TemplateCheckSightings)
      .ToList();
    return new TemplateResult(a.SaveTo, source, new TemplateCheck(sightings, look.Best["template"]));
  }

  /// <summary>Record mode: writes the Frame a look answered on, in colour, when asked.</summary>
  private static void SaveFrame(Mat frame, string? path)
  {
    if (path == null) return;
    var dir = Path.GetDirectoryName(path);
    if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
    Cv2.ImWrite(path, frame);
  }

  /// <summary>The Frame as a matcher sees it: gray, or an HSV mask; null keeps colour.</summary>
  private static Mat Filter(Mat frame, MatcherDto? matcher)
  {
    if (matcher == null) return frame.Clone();
    if (matcher.Kind == "gray") return frame.CvtColor(ColorConversionCodes.BGR2GRAY);
    var (lower, upper) = HsvBounds(matcher);
    return ImageProcessing.BuildHsvMask(frame, lower, upper);
  }

  private static (ImageProcessing.HsvColor lower, ImageProcessing.HsvColor upper) HsvBounds(MatcherDto matcher)
  {
    if (matcher.Kind != "hsv" || matcher.Lower == null || matcher.Upper == null)
      throw new ProtocolException(ErrorCodes.BadRequest, "An hsv matcher needs lower and upper bounds");
    return (
      new ImageProcessing.HsvColor(matcher.Lower.H, matcher.Lower.S, matcher.Lower.V),
      new ImageProcessing.HsvColor(matcher.Upper.H, matcher.Upper.S, matcher.Upper.V));
  }

  private static void Validate(TargetDto target)
  {
    if (string.IsNullOrWhiteSpace(target.Image))
      throw new ProtocolException(ErrorCodes.BadRequest, "A Target needs an image");
    if (target.Threshold is < 0.0 or > 1.0)
      throw new ProtocolException(ErrorCodes.BadRequest, "threshold must be between 0 and 1");
    if (target.Matcher.Kind is not ("gray" or "hsv"))
      throw new ProtocolException(ErrorCodes.BadRequest, $"Unknown matcher: {target.Matcher.Kind}");
    if (target.Matcher.Kind == "hsv") HsvBounds(target.Matcher);
    if (!File.Exists(target.Image))
      throw new FileNotFoundException($"Image file not found: {target.Image}", target.Image);
  }

  /// <summary>Each Target's image, validated and read from disk once per request.</summary>
  private sealed class Templates : IDisposable
  {
    private readonly Dictionary<string, Mat> _byName = new();

    public Mat this[string name] => _byName[name];

    public static Templates Load(Dictionary<string, TargetDto> targets)
    {
      foreach (var target in targets.Values) Validate(target);
      var templates = new Templates();
      try
      {
        foreach (var (name, target) in targets)
          templates._byName[name] = ImageProcessing.LoadImage(target.Image);
        return templates;
      }
      catch
      {
        templates.Dispose();
        throw;
      }
    }

    public void Dispose()
    {
      foreach (var template in _byName.Values) template.Dispose();
    }
  }

  /// <summary>Matches every Target on one Frame; each filter is built once.</summary>
  private static LookResult Match(
    Mat frame, Dictionary<string, TargetDto> targets, Templates templates, bool debug, CancellationToken ct)
  {
    var filtered = new Dictionary<string, Mat>();
    var sightings = new Dictionary<string, List<SightingDto>>();
    var bestScores = new Dictionary<string, double>();
    var debugPaths = debug ? new Dictionary<string, string>() : null;
    try
    {
      foreach (var (name, target) in targets)
      {
        ct.ThrowIfCancellationRequested();
        var key = target.Matcher.Kind == "gray"
          ? "gray"
          : $"hsv:{target.Matcher.Lower}:{target.Matcher.Upper}";
        if (!filtered.TryGetValue(key, out var view))
        {
          view = Filter(frame, target.Matcher);
          filtered[key] = view;
        }

        var template = templates[name];
        var region = target.Region == null
          ? null
          : new ImageProcessing.RegionRect(target.Region.X, target.Region.Y, target.Region.Width, target.Region.Height);
        var (matches, best) = ImageProcessing.MatchInRegion(view, template, region, target.Threshold, ct);
        sightings[name] = matches
          .Select(m => new SightingDto(new PointDto(m.Point.X, m.Point.Y), m.Similarity))
          .ToList();
        bestScores[name] = best;

        if (debugPaths != null)
        {
          Log.Info($"look {name}: {matches.Count} sighting(s), best score {best:F4}, threshold {target.Threshold:F4}");
          debugPaths[name] = ImageProcessing.SaveAnnotated(frame, template.Size(), matches, region, name);
        }
      }
    }
    finally
    {
      foreach (var view in filtered.Values) view.Dispose();
    }

    return new LookResult(sightings, bestScores, debugPaths);
  }
}
