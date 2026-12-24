using System.Security.Cryptography;
using OpenCvSharp;

namespace IdleonHelperBackend.Game;

/// <summary>A picture that has not changed: its Frame's hash, and when it was first seen.</summary>
internal sealed record PictureStill(string Frame, DateTimeOffset Since);

/// <summary>A fresh Frame, how long its picture has been the same, and the process it is of.</summary>
internal sealed record TakenFrame(Mat Image, PictureStill Still, int ProcessId);

/// <summary>
/// Remembers since when the Game window's picture has been the same, over every
/// Frame taken, and reports it once when it has been for ReportAfter. A picture
/// is the same while its hash and its process are. Time in which nobody takes a
/// Frame counts too, so the Freeze check looks again before it believes it.
/// Frames tells it of one Frame at a time.
/// </summary>
internal sealed class StillPicture(TimeProvider clock, Action<PictureStill> report)
{
  public static readonly TimeSpan ReportAfter = TimeSpan.FromSeconds(10);

  private PictureStill? _still;
  private int _processId;
  private long _first;
  private bool _reported;

  public PictureStill See(string frame, int processId)
  {
    if (_still == null || _still.Frame != frame || _processId != processId)
    {
      _still = new PictureStill(frame, clock.GetUtcNow());
      _processId = processId;
      _first = clock.GetTimestamp();
      _reported = false;
    }
    else if (!_reported && clock.GetElapsedTime(_first) >= ReportAfter)
    {
      _reported = true;
      report(_still);
    }
    return _still;
  }
}

/// <summary>
/// The one way to a fresh Frame. Frames are taken one at a time: PrintWindow
/// blocks until the game has painted on its own UI thread (ADR 0016). A capture
/// that fails (no window, minimized, all black) is no Frame, so it neither
/// starts nor ends a still picture.
/// </summary>
internal sealed class Frames(Func<CancellationToken, (Mat Image, int ProcessId)> capture, StillPicture still)
{
  private readonly SemaphoreSlim _gate = new(1, 1);

  public async Task<TakenFrame> Take(CancellationToken ct)
  {
    await _gate.WaitAsync(ct);
    try
    {
      var (image, processId) = capture(ct);
      return new TakenFrame(image, still.See(Hash(image), processId), processId);
    }
    finally
    {
      _gate.Release();
    }
  }

  /// <summary>Runs work on the window while no Frame is taken: a capture puts a wrong size right itself.</summary>
  public async Task Between(Func<Task> work, CancellationToken ct)
  {
    await _gate.WaitAsync(ct);
    try
    {
      await work();
    }
    finally
    {
      _gate.Release();
    }
  }

  /// <summary>
  /// A hash of the Frame's pixels (SHA-256, first 16 hex digits): equal for
  /// byte-identical Frames, in every process.
  /// </summary>
  public static string Hash(Mat frame)
  {
    using var continuous = frame.IsContinuous() ? null : frame.Clone();
    var source = continuous ?? frame;
    var length = (int)(source.Total() * source.ElemSize());
    byte[] hash;
    unsafe
    {
      hash = SHA256.HashData(new ReadOnlySpan<byte>((void*)source.Data, length));
    }
    return Convert.ToHexStringLower(hash, 0, 8);
  }
}
