using System.Text.Json;
using System.Text.Json.Serialization;

namespace IdleonHelperBackend.Protocol;

// The wire protocol (ADR 0003): newline-delimited JSON, camelCase, over stdin
// (requests, cancel) and stdout (replies, events). This is the one module on
// the C# side that knows the wire shapes; its TypeScript twin is
// src/bun/game/protocol.ts. Shared fixtures live in protocol-fixtures/ and are
// checked here with `--check-fixtures`.

internal static class Wire
{
  public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
  {
    RespectNullableAnnotations = true,
    RespectRequiredConstructorParameters = true,
    DefaultIgnoreCondition = JsonIgnoreCondition.Never,
  };
}

public record PointDto(int X, int Y);

public record RectDto(int X, int Y, int Width, int Height);

public record HsvDto(int H, int S, int V);

/// <summary>"gray", or "hsv" with lower and upper bounds.</summary>
public record MatcherDto(string Kind, HsvDto? Lower = null, HsvDto? Upper = null);

/// <summary>Region bounds where a Sighting's point may lie, inclusive; null is the whole window.</summary>
public record TargetDto(string Image, MatcherDto Matcher, RectDto? Region, double Threshold);

public record ClickDto(int Times, int Interval, int HoldTime);

// Request arguments, by op. They sit beside id, runId, op and deadlineMs.
// SaveFrameTo (record mode, opt-in) is the absolute path to write the Frame a
// look answered on as a PNG; absent, no Frame is written. Frame (dev tooling
// only, ADR 0006) is the absolute path of a saved Frame PNG to read instead of
// capturing the Game window; absent, the window is captured.

public record LookArgs(Dictionary<string, TargetDto> Targets, bool Debug, string? SaveFrameTo = null, string? Frame = null);

public record WaitForArgs(Dictionary<string, TargetDto> Targets, int TimeoutMs, int IntervalMs, bool Debug, string? SaveFrameTo = null);

public record ClassifyArgs(List<RectDto> Regions, List<string> Templates, MatcherDto Matcher, double Threshold, bool Debug, string? SaveFrameTo = null, string? Frame = null);

public record ClickArgs(PointDto Point, int Times, int Interval, int HoldTime);

public record ClickAllArgs(List<PointDto> Points, int Interval, int HoldTime);

public record ClickWhenSeenArgs(TargetDto Target, int TimeoutMs, int IntervalMs, bool Debug, ClickDto Click, string? SaveFrameTo = null);

public record DragArgs(PointDto Start, PointDto End, int Interval, int StepSize, int StepDelay, int HoldTime, bool Instant);

public record DragForArgs(PointDto Start, PointDto End, int DurationMs, int StepSize, int StepDelay, int HoldTime);

public record ScrollArgs(PointDto Point, int Delta, int Times, int Interval);

/// <summary>Puts the mouse over Point; no button is pressed or released.</summary>
public record HoverArgs(PointDto Point);

public record KeyArgs(int Key, int HoldTime);

public record SnapshotArgs(MatcherDto? Matcher, string? Frame = null);

/// <summary>sessionLocked takes no arguments.</summary>
public record SessionLockedArgs;

/// <summary>stillPicture takes no arguments: it always looks at a fresh Frame.</summary>
public record StillPictureArgs;

/// <summary>The picture of the name in the bar at the bottom of one Frame (CharacterName).</summary>
public record KeepNameArgs(string? Frame = null);

/// <summary>
/// Compares a kept picture of a name (Name, as keepName answered it) with the
/// name on one Frame: Place "bar" is the bar at the bottom of the window,
/// "panel" the one at the top right of the main menu. Without a Name it only says
/// whether the place is there: "other" or "none".
/// </summary>
public record CompareNameArgs(string? Name, string Place, string? Frame = null);

/// <summary>resizeWindow takes no arguments: a little larger, then back to its size.</summary>
public record ResizeWindowArgs;

/// <summary>The proof of a Frozen game: only this start of the game, still showing this Frame's hash, is closed.</summary>
public record CloseGameArgs(GameProcessDto Process, string Frame);

/// <summary>startGame takes no arguments.</summary>
public record StartGameArgs;

/// <summary>
/// Cuts Region out of a Frame (the Frame file, or a fresh Frame), filtered
/// through Matcher when given, and writes it as a PNG to the absolute SaveTo.
/// An existing file is refused unless Overwrite.
/// </summary>
public record TemplateArgs(
  RectDto Region,
  string SaveTo,
  MatcherDto? Matcher = null,
  string? Frame = null,
  bool Overwrite = false);

/// <summary>A glyph: the digit it stands for and its mask image (see ReadSlotsArgs).</summary>
public record GlyphDto(int Value, string Image);

/// <summary>A glyph is accepted at MaxDistance or less when the next-best glyph is at least Margin worse.</summary>
public record GlyphAcceptDto(int MaxDistance, int Margin);

/// <summary>
/// How a right-aligned number label is read. A pixel is fill when its V is at
/// least FillV. Anchor is the offset from a position to the right-most glyph's
/// last fill column (x) and first fill row (y). Glyphs are read from the right,
/// Gap columns apart; Last accepts the right-most one, More each one to its
/// left (a leading 0 is never read), at most MaxGlyphs in all.
/// </summary>
public record LabelRuleDto(
  List<GlyphDto> Glyphs,
  int FillV,
  PointDto Anchor,
  int Gap,
  GlyphAcceptDto Last,
  GlyphAcceptDto More,
  int MaxGlyphs);

/// <summary>The region around a position, centred, whose pixels at V >= BrightV are counted.</summary>
public record SlotRegionDto(int Width, int Height, int BrightV);

/// <summary>
/// Poll Frames until a watched position (an index into Positions) reads
/// differently from Previous, or TimeoutMs passes. Compare "label" (the
/// default): its number, or whether its region has bright pixels; "pixels":
/// which pixels of its region are bright (Mask), for text that is no label.
/// </summary>
public record ReadSlotsUntilDto(
  List<SlotReadDto> Previous,
  List<int> Watch,
  int TimeoutMs,
  int IntervalMs,
  string? Compare = null);

/// <summary>
/// Reads a number label, a sample colour and a bright-pixel count at each
/// position of one Frame. A glyph image is gray: 255 fill, 0 must be dark, any
/// other value ignored, with a one-pixel margin around its fill box.
/// </summary>
public record ReadSlotsArgs(
  List<PointDto> Positions,
  LabelRuleDto Label,
  PointDto Sample,
  SlotRegionDto Region,
  ReadSlotsUntilDto? Until = null,
  string? SaveFrameTo = null,
  string? Frame = null);

/// <summary>A text glyph: the text it stands for and its mask image (see ReadTextArgs).</summary>
public record TextGlyphDto(string Text, string Image);

/// <summary>
/// Reads one line of text in Region of one Frame (ADR 0041). A pixel is fill
/// when its V is at least FillV. Every run of columns with a fill pixel in the
/// Region's rows is one glyph place, matched against each glyph with its first
/// fill column on the run's first and its top row on the Region's top. A glyph
/// image is gray: 255 fill, 0 must be dark, any other value ignored, with a
/// one-pixel margin left and right of its fill.
/// </summary>
public record ReadTextArgs(
  RectDto Region,
  List<TextGlyphDto> Glyphs,
  int FillV,
  GlyphAcceptDto Accept,
  string? SaveFrameTo = null,
  string? Frame = null);

/// <summary>
/// Reads each of Regions, all on one Frame, as ReadTextArgs reads its one
/// (ADR 0081): for texts that something bright between them would run into.
/// </summary>
public record ReadTextsArgs(
  List<RectDto> Regions,
  List<TextGlyphDto> Glyphs,
  int FillV,
  GlyphAcceptDto Accept,
  string? SaveFrameTo = null,
  string? Frame = null);

/// <summary>The envelope every request shares.</summary>
public record RequestHeader(string Id, string RunId, string Op, int DeadlineMs);

// Results, by op. Input ops reply with a null result.

public record SightingDto(PointDto Point, double Score);

/// <summary>Best is each Target's best score on the Frame, even below its threshold (for Probes).</summary>
public record LookResult(
  Dictionary<string, List<SightingDto>> Sightings,
  Dictionary<string, double> Best,
  Dictionary<string, string>? DebugPaths);

/// <summary>Image is the best template's name (file name without extension), or null.</summary>
public record ClassificationDto(string? Image, double Score, int NonZeroPixels, string? DebugPath);

public record ClassifyResult(List<ClassificationDto> Results);

public record ClickWhenSeenResult(SightingDto? Sighting, string? DebugPath);

public record SnapshotResult(string Path);

/// <summary>
/// One position's read: the number on its label (null when none was accepted);
/// the right-most glyph place's best and next-best distances and the best
/// glyph's value there (even when rejected); the HSV at the sample point; and
/// the bright pixels in its region: their count, and Mask, a hash of which
/// pixels they are (0 when none).
/// </summary>
public record SlotReadDto(int? Value, int Best, int NextBest, int Nearest, HsvDto Hsv, int Bright, int Mask = 0);

/// <summary>
/// Every position's read, in order; TimedOut when an until passed its timeout
/// unchanged. Frame is a hash of the whole Frame read (its pixels): equal
/// hashes mean byte-identical Frames, which a live game does not show for
/// long (Frozen Frames, #243).
/// </summary>
public record ReadSlotsResult(List<SlotReadDto> Slots, bool TimedOut, string Frame);

/// <summary>
/// One glyph place of a text read: its first column (X) and width; the glyph
/// accepted there (Text, null when none was); the best glyph's text even when
/// rejected (Nearest), and the best and next-best distances.
/// </summary>
public record TextPlaceDto(int X, int Width, string? Text, string Nearest, int Best, int NextBest);

/// <summary>
/// A text read: Text joins every place's glyph, "?" for a place none was
/// accepted at; Places lists them left to right. Frame as in ReadSlotsResult.
/// </summary>
public record ReadTextResult(string Text, List<TextPlaceDto> Places, string Frame);

/// <summary>The Text of each region, in request order. Frame as in ReadSlotsResult.</summary>
public record ReadTextsResult(List<string> Texts, string Frame);

/// <summary>Locked: the Windows session is locked or disconnected (for the log; Frames stay fresh, ADR 0016).</summary>
public record SessionLockedResult(bool Locked);

/// <summary>One start of the game: its process id and when it started, in Unix ms.</summary>
public record GameProcessDto(int Id, long StartedAt);

/// <summary>
/// A fresh Frame's hash (Frame, as in ReadSlotsResult), when that picture was
/// first seen without a change since (Unix ms), and the game's process.
/// </summary>
public record StillPictureResult(string Frame, long Since, GameProcessDto Process);

/// <summary>
/// The picture of the name, for compareName; null when the Frame shows no bar.
/// It shows a player's name: it is never logged.
/// </summary>
public record KeepNameResult(string? Name);

/// <summary>Seen: "same", "other", or "none" when that place is not on the Frame.</summary>
public record CompareNameResult(string Seen);

/// <summary>
/// The game is closed. AskMs: how long it had to go by itself; ForceMs: how
/// long forcing it took after that, null when asking was enough;
/// ForcedChildren: the child processes that had to be ended one by one.
/// SteamMs: the wait for Steam to let go of the game; SteamStillCounts: what
/// Steam's Running said at its end.
/// </summary>
public record CloseGameResult(int AskMs, int? ForceMs, int ForcedChildren, int SteamMs, bool SteamStillCounts);

/// <summary>
/// The game was started and its window is there. ProcessMs and WindowMs count
/// from the moment Steam was asked. SteamWasRunning: before that; SteamUpdated:
/// it updated the game first; SessionConnected: whether the Windows session was
/// connected when Steam was asked (a locked one is).
/// </summary>
public record StartGameResult(
  GameProcessDto Process, int ProcessMs, int WindowMs, bool SteamWasRunning, bool SteamUpdated, bool SessionConnected);

/// <summary>
/// Path is the template written; Frame the source Frame it was cut from (the
/// Frame file, or the fresh Frame saved beside snapshots); Check a look for
/// the new template on that Frame, whose best score is about 1.
/// </summary>
public record TemplateResult(string Path, string Frame, TemplateCheck Check);

/// <summary>The self-check look: its best Sightings (at most ten, best first) and best score.</summary>
public record TemplateCheck(List<SightingDto> Sightings, double Best);

public static class ErrorCodes
{
  public const string Cancelled = "cancelled";
  public const string Timeout = "timeout";
  public const string BadRequest = "bad-request";
  public const string NotFoundFile = "not-found-file";
  public const string NoGameWindow = "no-game-window";
  public const string Internal = "internal";

  // Why closeGame closed nothing: the game is not as the proof says, or could
  // not be closed or started again. startGame answers steam-missing too.
  public const string SteamMissing = "steam-missing";
  public const string OtherProcess = "other-process";
  public const string OtherFrame = "other-frame";
  public const string NoRights = "no-rights";

  /// <summary>closeGame forced the game, and a process of it is still there.</summary>
  public const string NotClosed = "not-closed";

  // Why startGame did not get the game: it was there already, Steam started
  // no process in time, or the process showed no window in time.
  public const string AlreadyRunning = "already-running";
  public const string NoProcess = "no-process";
  public const string NoWindow = "no-window";
}

/// <summary>A failure with its protocol error code.</summary>
public class ProtocolException(string code, string message) : Exception(message)
{
  public string Code { get; } = code;
}

/// <summary>A parsed stdin line: a request or a cancel.</summary>
public abstract record Incoming;

public record CancelMessage(string RunId) : Incoming;

public record RequestMessage(RequestHeader Header, object Args) : Incoming;

internal static class Parser
{
  public static readonly IReadOnlyDictionary<string, Type> ArgTypes = new Dictionary<string, Type>
  {
    ["look"] = typeof(LookArgs),
    ["waitFor"] = typeof(WaitForArgs),
    ["classify"] = typeof(ClassifyArgs),
    ["click"] = typeof(ClickArgs),
    ["clickAll"] = typeof(ClickAllArgs),
    ["clickWhenSeen"] = typeof(ClickWhenSeenArgs),
    ["drag"] = typeof(DragArgs),
    ["dragFor"] = typeof(DragForArgs),
    ["scroll"] = typeof(ScrollArgs),
    ["hover"] = typeof(HoverArgs),
    ["key"] = typeof(KeyArgs),
    ["snapshot"] = typeof(SnapshotArgs),
    ["template"] = typeof(TemplateArgs),
    ["readSlots"] = typeof(ReadSlotsArgs),
    ["readText"] = typeof(ReadTextArgs),
    ["readTexts"] = typeof(ReadTextsArgs),
    ["sessionLocked"] = typeof(SessionLockedArgs),
    ["stillPicture"] = typeof(StillPictureArgs),
    ["keepName"] = typeof(KeepNameArgs),
    ["compareName"] = typeof(CompareNameArgs),
    ["resizeWindow"] = typeof(ResizeWindowArgs),
    ["closeGame"] = typeof(CloseGameArgs),
    ["startGame"] = typeof(StartGameArgs),
  };

  /// <summary>
  /// Parses one stdin line. Throws ProtocolException(bad-request) with the
  /// request id when one could be read, so the caller can still reply.
  /// </summary>
  public static Incoming Parse(string line, out string? id)
  {
    id = null;
    JsonElement root;
    try
    {
      using var doc = JsonDocument.Parse(line);
      root = doc.RootElement.Clone();
    }
    catch (JsonException ex)
    {
      throw new ProtocolException(ErrorCodes.BadRequest, $"Invalid JSON: {ex.Message}");
    }

    if (root.ValueKind != JsonValueKind.Object)
      throw new ProtocolException(ErrorCodes.BadRequest, "A message must be a JSON object");

    if (root.TryGetProperty("cancel", out var cancel))
    {
      return cancel.ValueKind == JsonValueKind.String
        ? new CancelMessage(cancel.GetString()!)
        : throw new ProtocolException(ErrorCodes.BadRequest, "cancel must name a Run id");
    }

    if (root.TryGetProperty("id", out var idElement) && idElement.ValueKind == JsonValueKind.String)
      id = idElement.GetString();

    try
    {
      var header = root.Deserialize<RequestHeader>(Wire.Json)
                   ?? throw new ProtocolException(ErrorCodes.BadRequest, "Empty request");
      if (!ArgTypes.TryGetValue(header.Op, out var argType))
        throw new ProtocolException(ErrorCodes.BadRequest, $"Unknown op: {header.Op}");
      var args = root.Deserialize(argType, Wire.Json)
                 ?? throw new ProtocolException(ErrorCodes.BadRequest, $"Missing arguments for {header.Op}");
      return new RequestMessage(header, args);
    }
    catch (JsonException ex)
    {
      throw new ProtocolException(ErrorCodes.BadRequest, $"Invalid request: {ex.Message}");
    }
  }
}
