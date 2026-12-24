using System.Text;
using System.Text.Json;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// The only writer of stdout: replies and events, one JSON line each. Every
/// other Console write is redirected to stderr at startup, so nothing but
/// protocol messages reaches stdout.
/// </summary>
internal static class Output
{
  private static readonly object Gate = new();
  private static TextWriter _writer = TextWriter.Null;

  public static void Attach(Stream stdout)
  {
    _writer = new StreamWriter(stdout, new UTF8Encoding(false)) { AutoFlush = false, NewLine = "\n" };
  }

  public static string OkLine(string id, object? result) =>
    JsonSerializer.Serialize(new { id, ok = true, result }, Wire.Json);

  public static string ErrorLine(string id, string code, string message) =>
    JsonSerializer.Serialize(new { id, ok = false, error = new { code, message } }, Wire.Json);

  public static string LogLine(string? runId, string level, string message) =>
    JsonSerializer.Serialize(new { @event = "log", runId, level, message }, Wire.Json);

  public static string PictureStillLine(string frame, long since) =>
    JsonSerializer.Serialize(new { @event = "pictureStill", frame, since }, Wire.Json);

  public static void Ok(string id, object? result) => Write(OkLine(id, result));

  public static void Error(string id, string code, string message) => Write(ErrorLine(id, code, message));

  public static void Event(string line) => Write(line);

  private static void Write(string line)
  {
    lock (Gate)
    {
      _writer.WriteLine(line);
      _writer.Flush();
    }
  }
}

/// <summary>
/// The backend's own logs, as log events tagged with the Run whose request
/// is being handled on this async flow.
/// </summary>
public static class Log
{
  private static readonly AsyncLocal<string?> CurrentRunId = new();

  public static string? RunId
  {
    get => CurrentRunId.Value;
    set => CurrentRunId.Value = value;
  }

  public static void Info(string message) => Write("log", message);

  public static void Warn(string message) => Write("warn", message);

  public static void Error(string message) => Write("error", message);

  private static void Write(string level, string message) =>
    Output.Event(Output.LogLine(RunId, level, message));
}
