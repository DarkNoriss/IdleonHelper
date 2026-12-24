using System.Runtime.Versioning;
using IdleonHelperBackend.Game;
using IdleonHelperBackend.Utils;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// One parse, validate, call, reply path for every request. Each request runs
/// on its own task with a token that ends when its Run is cancelled, its own
/// deadline passes, or the backend shuts down. Input steps share one ordered
/// lane (one mouse), entered in the order requests were read; looks run
/// alongside. A request's deadline starts when its work starts, not while it
/// waits for the lane.
/// </summary>
[SupportedOSPlatform("windows10.0.19041.0")]
internal sealed class Dispatcher(
  CancellationToken shutdown,
  Func<RequestHeader, object, CancellationToken, Task<object?>> run,
  Func<string, bool> isInput,
  InputLane lane)
{
  /// <summary>The Dispatcher over the real Game operations.</summary>
  public static Dispatcher ForGame(CancellationToken shutdown) =>
    new(shutdown, (header, args, ct) => GameOps.Run(header.Op, args, ct), GameOps.IsInput, GameOps.Lane);

  private sealed class RunState
  {
    public CancellationTokenSource Source { get; } = new();
    public int InFlight;
  }

  private readonly object _gate = new();
  private readonly Dictionary<string, RunState> _runs = new();
  private readonly List<Task> _inFlight = [];

  /// <summary>
  /// Handles one stdin line; requests are started, not awaited. Called from
  /// the one stdin reader, so input requests take their lane tickets in order.
  /// </summary>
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
      foreach (var state in _runs.Values) state.Source.Cancel();
      return Task.WhenAll(_inFlight.ToArray());
    }
  }

  /// <summary>
  /// Cancels the Run's in-flight requests. Its state leaves the map at once, so
  /// a later Run with the same id starts afresh; the last of the cancelled
  /// requests to finish disposes it.
  /// </summary>
  private void Cancel(string runId)
  {
    lock (_gate)
    {
      if (!_runs.Remove(runId, out var state)) return;
      state.Source.Cancel();
    }
  }

  private void Start(RequestMessage request)
  {
    RunState state;
    lock (_gate)
    {
      if (!_runs.TryGetValue(request.Header.RunId, out state!))
      {
        state = new RunState();
        _runs[request.Header.RunId] = state;
      }
      state.InFlight++;
    }

    var ticket = isInput(request.Header.Op) ? lane.Take() : null;
    var task = Task.Run(() => Handle(request, state, ticket));
    lock (_gate)
    {
      _inFlight.Add(task);
      _inFlight.RemoveAll(t => t.IsCompleted);
    }
  }

  private async Task Handle(RequestMessage request, RunState state, InputLane.Ticket? ticket)
  {
    var header = request.Header;
    Log.RunId = header.RunId;
    using var stopped = CancellationTokenSource.CreateLinkedTokenSource(state.Source.Token, shutdown);
    CancellationTokenSource? deadline = null;

    try
    {
      if (ticket != null) await ticket.WaitAsync(stopped.Token);
      deadline = new CancellationTokenSource(Math.Max(header.DeadlineMs, 1));
      using var linked = CancellationTokenSource.CreateLinkedTokenSource(stopped.Token, deadline.Token);
      var result = await run(header, request.Args, linked.Token);
      Output.Ok(header.Id, result);
    }
    catch (Exception ex)
    {
      // Cancellation can surface as any exception (a capture turns it into a
      // timeout), so the token says why the request stopped. A ProtocolException
      // is an answer of its own, also after a cancel: a close that has begun
      // goes on, and says what became of the game.
      var (code, message) =
        ex is ProtocolException ? Classify(ex)
        : stopped.IsCancellationRequested
          ? (ErrorCodes.Cancelled, "Operation was cancelled")
          : deadline?.IsCancellationRequested == true
            ? (ErrorCodes.Timeout, $"{header.Op} passed its deadline of {header.DeadlineMs} ms")
            : Classify(ex);
      Output.Error(header.Id, code, message);
    }
    finally
    {
      ticket?.Release();
      deadline?.Dispose();
      lock (_gate)
      {
        state.InFlight--;
        if (state.InFlight == 0)
        {
          if (_runs.TryGetValue(header.RunId, out var current) && current == state)
            _runs.Remove(header.RunId);
          state.Source.Dispose();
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
