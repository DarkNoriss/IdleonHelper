using System.Runtime.Versioning;
using IdleonHelperBackend.Game;
using IdleonHelperBackend.Utils;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// One parse, validate, call, reply path for every request. Each request runs
/// on its own task with a token that ends when its Run is cancelled, its own
/// deadline passes, or the backend shuts down. Input steps share one ordered
/// lane (one mouse); looks run alongside.
/// </summary>
[SupportedOSPlatform("windows10.0.19041.0")]
internal sealed class Dispatcher(CancellationToken shutdown)
{
  private sealed class RunState
  {
    public CancellationTokenSource Source { get; } = new();
    public int InFlight;
  }

  private readonly object _gate = new();
  private readonly Dictionary<string, RunState> _runs = new();
  private readonly List<Task> _inFlight = [];

  /// <summary>Handles one stdin line; requests are started, not awaited.</summary>
  public void Accept(string line)
  {
    if (string.IsNullOrWhiteSpace(line)) return;

    Incoming message;
    string? id = null;
    try
    {
      // `id` is set as soon as it is read, so a bad request still gets a reply.
      message = Parser.Parse(line, out id);
    }
    catch (ProtocolException ex)
    {
      if (id != null) Output.Error(id, ex.Code, ex.Message);
      else Log.Error($"Unreadable message: {ex.Message}");
      return;
    }

    switch (message)
    {
      case CancelMessage cancel:
        Cancel(cancel.RunId);
        break;
      case RequestMessage request:
        Start(request);
        break;
    }
  }

  /// <summary>Waits for in-flight requests after stdin closed and everything was cancelled.</summary>
  public Task DrainAsync()
  {
    lock (_gate)
    {
      foreach (var run in _runs.Values) run.Source.Cancel();
      return Task.WhenAll(_inFlight.ToArray());
    }
  }

  private void Cancel(string runId)
  {
    lock (_gate)
    {
      if (!_runs.Remove(runId, out var run)) return;
      run.Source.Cancel();
    }
  }

  private void Start(RequestMessage request)
  {
    RunState run;
    lock (_gate)
    {
      if (!_runs.TryGetValue(request.Header.RunId, out run!))
      {
        run = new RunState();
        _runs[request.Header.RunId] = run;
      }
      run.InFlight++;
    }

    var task = Task.Run(() => Handle(request, run));
    lock (_gate)
    {
      _inFlight.Add(task);
      _inFlight.RemoveAll(t => t.IsCompleted);
    }
  }

  private async Task Handle(RequestMessage request, RunState run)
  {
    var header = request.Header;
    Log.RunId = header.RunId;
    using var deadline = new CancellationTokenSource(Math.Max(header.DeadlineMs, 1));
    using var linked = CancellationTokenSource.CreateLinkedTokenSource(run.Source.Token, deadline.Token, shutdown);
    var ct = linked.Token;

    try
    {
      var result = await GameOps.Run(header.Op, request.Args, ct);
      Output.Ok(header.Id, result);
    }
    catch (Exception ex)
    {
      // Cancellation can surface as any exception (a capture turns it into a
      // timeout), so the token says why the request stopped.
      var (code, message) =
        run.Source.IsCancellationRequested || shutdown.IsCancellationRequested
          ? (ErrorCodes.Cancelled, "Operation was cancelled")
          : deadline.IsCancellationRequested
            ? (ErrorCodes.Timeout, $"{header.Op} passed its deadline of {header.DeadlineMs} ms")
            : Classify(ex);
      Output.Error(header.Id, code, message);
    }
    finally
    {
      lock (_gate)
      {
        run.InFlight--;
        if (run.InFlight == 0
            && _runs.TryGetValue(header.RunId, out var current)
            && current == run)
        {
          _runs.Remove(header.RunId);
          run.Source.Dispose();
        }
      }
    }
  }

  private static (string code, string message) Classify(Exception ex) => ex switch
  {
    ProtocolException p => (p.Code, p.Message),
    FileNotFoundException f => (ErrorCodes.NotFoundFile, f.Message),
    GameWindowNotFoundException w => (ErrorCodes.NoGameWindow, w.Message),
    ArgumentException a => (ErrorCodes.BadRequest, a.Message),
    _ => (ErrorCodes.Internal, ex.Message),
  };
}
