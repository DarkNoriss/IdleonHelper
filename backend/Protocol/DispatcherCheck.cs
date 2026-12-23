using System.Collections.Concurrent;
using System.Runtime.Versioning;
using System.Text;
using System.Text.Json.Nodes;
using IdleonHelperBackend.Game;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// `--check-dispatcher`: drives the Dispatcher with stdin lines and a fake set
/// of operations (no Game window, no mouse) and checks its replies: the input
/// lane's order, deadlines, and cancellation.
/// </summary>
[SupportedOSPlatform("windows10.0.19041.0")]
internal static class DispatcherCheck
{
  public static async Task<int> Run()
  {
    var checks = new (string name, Func<Task> check)[]
    {
      ("input requests run in the order they were read", InputOrder),
      ("time waiting for the input lane does not count against a deadline", DeadlineStartsWithWork),
      ("a request still passes its deadline once its work starts", DeadlinePasses),
      ("cancelling a Run cancels its queued input and lets the next Run in", CancelWhileQueued),
    };

    var failures = 0;
    foreach (var (name, check) in checks)
    {
      try
      {
        await check().WaitAsync(TimeSpan.FromSeconds(10));
        Console.WriteLine($"ok   {name}");
      }
      catch (Exception ex)
      {
        failures++;
        Console.WriteLine($"FAIL {name}: {ex.Message}");
      }
    }

    Console.WriteLine(failures == 0 ? $"{checks.Length} dispatcher checks ok" : $"{failures} dispatcher check(s) failed");
    return failures == 0 ? 0 : 1;
  }

  /// <summary>A Dispatcher over fake operations: `key` holds the lane for `holdTime` ms.</summary>
  private sealed class Harness
  {
    public readonly ConcurrentQueue<string> Started = new();
    public readonly Replies Replies = new();
    public readonly Dispatcher Dispatcher;

    public Harness()
    {
      Output.Attach(Replies);
      Dispatcher = new Dispatcher(CancellationToken.None, Fake, GameOps.IsInput, new InputLane());
    }

    private async Task<object?> Fake(RequestHeader header, object args, CancellationToken ct)
    {
      Started.Enqueue(header.Id);
      if (args is KeyArgs key) await Task.Delay(key.HoldTime, ct);
      return null;
    }

    public void Key(string id, string runId, int holdMs, int deadlineMs) =>
      Dispatcher.Accept(
        $$"""{"id":"{{id}}","runId":"{{runId}}","op":"key","deadlineMs":{{deadlineMs}},"key":13,"holdTime":{{holdMs}}}""");
  }

  private static async Task InputOrder()
  {
    var harness = new Harness();
    var ids = Enumerable.Range(0, 200).Select(i => i.ToString()).ToList();
    foreach (var id in ids) harness.Key(id, "run-1", 0, 5000);
    await harness.Replies.WaitFor(ids.Count);
    var started = harness.Started.ToList();
    if (!started.SequenceEqual(ids))
      throw new Exception($"started in order {string.Join(",", started.Take(20))}...");
  }

  private static async Task DeadlineStartsWithWork()
  {
    var harness = new Harness();
    harness.Key("slow", "run-1", 400, 5000);
    harness.Key("quick", "run-1", 10, 200);
    await harness.Replies.WaitFor(2);
    harness.Replies.ExpectOk("quick");
  }

  private static async Task DeadlinePasses()
  {
    var harness = new Harness();
    harness.Key("long", "run-1", 2000, 50);
    await harness.Replies.WaitFor(1);
    harness.Replies.ExpectError("long", ErrorCodes.Timeout);
  }

  private static async Task CancelWhileQueued()
  {
    var harness = new Harness();
    harness.Key("holding", "run-1", 300, 5000);
    harness.Key("queued", "run-1", 10, 5000);
    harness.Key("other", "run-2", 10, 5000);
    harness.Dispatcher.Accept("""{"cancel":"run-1"}""");
    await harness.Replies.WaitFor(3);
    harness.Replies.ExpectError("holding", ErrorCodes.Cancelled);
    harness.Replies.ExpectError("queued", ErrorCodes.Cancelled);
    harness.Replies.ExpectOk("other");

    // A later Run with the same id starts afresh.
    harness.Key("again", "run-1", 10, 5000);
    await harness.Replies.WaitFor(4);
    harness.Replies.ExpectOk("again");
  }

  /// <summary>Collects the replies the Dispatcher writes, by request id.</summary>
  internal sealed class Replies : Stream
  {
    private readonly object _gate = new();
    private readonly StringBuilder _text = new();
    private readonly Dictionary<string, JsonNode> _byId = new();

    public async Task WaitFor(int count)
    {
      while (true)
      {
        lock (_gate)
        {
          if (_byId.Count >= count) return;
        }
        await Task.Delay(5);
      }
    }

    public void ExpectOk(string id)
    {
      var reply = Get(id);
      if (reply["ok"]!.GetValue<bool>() != true) throw new Exception($"{id} replied {reply.ToJsonString()}");
    }

    public void ExpectError(string id, string code)
    {
      var reply = Get(id);
      if (reply["error"]?["code"]?.GetValue<string>() != code)
        throw new Exception($"{id} replied {reply.ToJsonString()}, expected {code}");
    }

    private JsonNode Get(string id)
    {
      lock (_gate)
      {
        return _byId.TryGetValue(id, out var reply) ? reply : throw new Exception($"no reply for {id}");
      }
    }

    public override void Write(byte[] buffer, int offset, int count)
    {
      lock (_gate)
      {
        _text.Append(Encoding.UTF8.GetString(buffer, offset, count));
        var text = _text.ToString();
        int newline;
        while ((newline = text.IndexOf('\n')) >= 0)
        {
          var node = JsonNode.Parse(text[..newline])!;
          if (node["id"] is { } id) _byId[id.GetValue<string>()] = node;
          text = text[(newline + 1)..];
        }
        _text.Clear().Append(text);
      }
    }

    public override void Flush() { }
    public override bool CanRead => false;
    public override bool CanSeek => false;
    public override bool CanWrite => true;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
  }
}
