namespace IdleonHelperBackend.Game;

/// <summary>
/// The one input lane (one mouse): input steps run one at a time, in the
/// order their tickets were taken. A ticket is taken synchronously, so taking
/// it on the stdin reader thread fixes the order requests were read in.
/// </summary>
internal sealed class InputLane
{
  private readonly object _gate = new();
  private Task _tail = Task.CompletedTask;

  public Ticket Take()
  {
    var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    Task previous;
    lock (_gate)
    {
      previous = _tail;
      _tail = done.Task;
    }
    return new Ticket(previous, done);
  }

  /// <summary>A place in the lane. Release it once, whether or not the step ran.</summary>
  public sealed class Ticket(Task previous, TaskCompletionSource done)
  {
    /// <summary>Waits for every earlier ticket to be released.</summary>
    public Task WaitAsync(CancellationToken ct) => previous.WaitAsync(ct);

    /// <summary>
    /// Frees the lane for the next ticket, but never before the earlier ones:
    /// a ticket given up while still waiting keeps its place until they finish.
    /// </summary>
    public void Release() => previous.ContinueWith(
      _ => done.TrySetResult(), CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
  }
}
