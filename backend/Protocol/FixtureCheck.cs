using System.Text.Json;
using System.Text.Json.Nodes;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// `--check-fixtures &lt;dir&gt;`: decodes every shared protocol fixture the way the
/// backend would, and checks that what the backend writes serializes to the
/// fixture exactly. The TypeScript side checks the same files under bun test.
/// </summary>
internal static class FixtureCheck
{
  private static readonly Dictionary<string, Type?> ResultTypes = new()
  {
    ["reply-look"] = typeof(LookResult),
    ["reply-classify"] = typeof(ClassifyResult),
    ["reply-click-when-seen"] = typeof(ClickWhenSeenResult),
    ["reply-snapshot"] = typeof(SnapshotResult),
    ["reply-template"] = typeof(TemplateResult),
    ["reply-read-slots"] = typeof(ReadSlotsResult),
    ["reply-read-text"] = typeof(ReadTextResult),
    ["reply-read-texts"] = typeof(ReadTextsResult),
    ["reply-session-locked"] = typeof(SessionLockedResult),
    ["reply-still-picture"] = typeof(StillPictureResult),
    ["reply-keep-name"] = typeof(KeepNameResult),
    ["reply-compare-name"] = typeof(CompareNameResult),
    ["reply-close-game"] = typeof(CloseGameResult),
    ["reply-start-game"] = typeof(StartGameResult),
    ["reply-done"] = null,
  };

  public static int Run(string dir)
  {
    var failures = 0;
    var files = Directory.GetFiles(dir, "*.json").OrderBy(f => f).ToList();
    if (files.Count == 0)
    {
      Console.Error.WriteLine($"No fixtures in {dir}");
      return 1;
    }

    foreach (var file in files)
    {
      var name = Path.GetFileNameWithoutExtension(file);
      var text = File.ReadAllText(file).Trim();
      try
      {
        Check(name, text);
        Console.WriteLine($"ok   {name}");
      }
      catch (Exception ex)
      {
        failures++;
        Console.WriteLine($"FAIL {name}: {ex.Message}");
      }
    }

    Console.WriteLine(failures == 0 ? $"{files.Count} fixtures ok" : $"{failures} fixture(s) failed");
    return failures == 0 ? 0 : 1;
  }

  private static void Check(string name, string text)
  {
    if (name == "error-codes")
    {
      // A code the app does not know would leave it waiting for the reply.
      var ours = typeof(ErrorCodes).GetFields().Select(f => (string)f.GetRawConstantValue()!).Order();
      var shared = JsonSerializer.Deserialize<string[]>(text)!.Order();
      if (!ours.SequenceEqual(shared)) throw new Exception($"backend has {string.Join(" ", ours)}");
      return;
    }

    if (name.StartsWith("request-") || name == "cancel")
    {
      var parsed = Parser.Parse(text, out _);
      if (name == "cancel" && parsed is not CancelMessage) throw new Exception("not a cancel");
      if (name != "cancel" && parsed is not RequestMessage) throw new Exception("not a request");
      // Optional fields are ignored when misspelt, so check the opt-in one is read.
      if (name.EndsWith("-save-frame") && parsed is RequestMessage { Args: LookArgs { SaveFrameTo: null } })
        throw new Exception("saveFrameTo was not read");
      if (name.EndsWith("-frame") && !name.EndsWith("-save-frame") &&
          parsed is RequestMessage { Args: LookArgs { Frame: null } })
        throw new Exception("frame was not read");
      if (name == "request-template" &&
          parsed is not RequestMessage { Args: TemplateArgs { Frame: not null, Matcher: not null, SaveTo: not null } })
        throw new Exception("template arguments were not read");
      if (name.StartsWith("request-read-slots") &&
          parsed is not RequestMessage { Args: ReadSlotsArgs { Until: not null, Frame: not null } })
        throw new Exception("readSlots until and frame were not read");
      if (name == "request-read-text" &&
          parsed is not RequestMessage { Args: ReadTextArgs { Frame: not null, Accept: not null } })
        throw new Exception("readText frame and accept were not read");
      if (name == "request-read-texts" &&
          parsed is not RequestMessage { Args: ReadTextsArgs { Frame: not null, Accept: not null, Regions.Count: 2 } })
        throw new Exception("readTexts regions, frame and accept were not read");
      return;
    }

    var fixture = JsonNode.Parse(text)!;
    string written;
    if (name == "event-log")
    {
      written = Output.LogLine(
        fixture["runId"]?.GetValue<string>(), fixture["level"]!.GetValue<string>(), fixture["message"]!.GetValue<string>());
    }
    else if (name == "event-picture-still")
    {
      written = Output.PictureStillLine(fixture["frame"]!.GetValue<string>(), fixture["since"]!.GetValue<long>());
    }
    else if (name == "reply-error")
    {
      var error = fixture["error"]!;
      written = Output.ErrorLine(
        fixture["id"]!.GetValue<string>(), error["code"]!.GetValue<string>(), error["message"]!.GetValue<string>());
    }
    else if (ResultTypes.TryGetValue(name, out var type))
    {
      var result = type == null ? null : fixture["result"].Deserialize(type, Wire.Json);
      written = Output.OkLine(fixture["id"]!.GetValue<string>(), result);
    }
    else
    {
      throw new Exception("unknown fixture kind");
    }

    if (!JsonNode.DeepEquals(JsonNode.Parse(written), fixture))
      throw new Exception($"backend writes {written}");
  }
}
