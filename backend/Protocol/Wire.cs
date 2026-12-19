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

public record KeyArgs(int Key, int HoldTime);

public record SnapshotArgs(MatcherDto? Matcher, string? Frame = null);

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
    ["key"] = typeof(KeyArgs),
    ["snapshot"] = typeof(SnapshotArgs),
    ["template"] = typeof(TemplateArgs),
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
