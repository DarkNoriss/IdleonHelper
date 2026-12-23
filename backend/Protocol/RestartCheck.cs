using System.Runtime.Versioning;
using IdleonHelperBackend.Game;
using IdleonHelperBackend.Utils;
using OpenCvSharp;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// `--check-restart`: the backend's part in getting out of a Frozen game, with
/// no game. The still picture runs on made-up Frames and a clock handed in; what
/// touches a window runs on a stand-in program. A limit that must not run out
/// is long, so a slow machine changes no result (ADR 0043).
/// </summary>
[SupportedOSPlatform("windows10.0.19041.0")]
internal static class RestartCheck
{
  private static readonly TimeSpan Long = TimeSpan.FromSeconds(30);

  public static async Task<int> Run()
  {
    var checks = new (string name, Func<Task> check)[]
    {
      ("a picture still for 10 s is reported once", ReportedOnce),
      ("another picture, or another process, starts the 10 s again", StartsAgain),
      ("a picture seen again later is reported again", ReportedAgain),
      ("every Frame counts, and a failed capture is no Frame", FailedCapture),
      ("an all-black picture is an error", AllBlack),
      ("equal pictures have one hash in every process", StableHash),
      ("the new ops use no input lane", NoInputLane),
      ("the window is found by its title and its program", FoundByTitleAndProgram),
      ("the process is known by its id and start time", KnownProcess),
      ("a resize makes the window larger and puts it back", ResizeAndBack),
      ("a cancelled resize puts the window back", CancelledResize),
      ("a minimized window gives no Frame and is not resized", MinimizedWindow),
      ("the stand-in ends with its job", StandInEnds),
    };

    var failures = 0;
    foreach (var (name, check) in checks)
    {
      try
      {
        await Task.Run(check).WaitAsync(TimeSpan.FromSeconds(60));
        Console.WriteLine($"ok   {name}");
      }
      catch (Exception ex)
      {
        failures++;
        Console.WriteLine($"FAIL {name}: {ex.Message}");
      }
    }

    Console.WriteLine(failures == 0 ? $"{checks.Length} restart checks ok" : $"{failures} restart check(s) failed");
    return failures == 0 ? 0 : 1;
  }

  /// <summary>A clock that stands still until it is moved.</summary>
  private sealed class HandClock : TimeProvider
  {
    public static readonly DateTimeOffset Start = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
    private TimeSpan _passed;

    public void Pass(double seconds) => _passed += TimeSpan.FromSeconds(seconds);

    public override long TimestampFrequency => TimeSpan.TicksPerSecond;
    public override long GetTimestamp() => _passed.Ticks;
    public override DateTimeOffset GetUtcNow() => Start + _passed;
  }

  private sealed class Watch
  {
    public readonly HandClock Clock = new();
    public readonly List<PictureStill> Reports = [];
    public readonly StillPicture Still;

    public Watch() => Still = new StillPicture(Clock, Reports.Add);

    public PictureStill After(double seconds, string frame, int process = 1)
    {
      Clock.Pass(seconds);
      return Still.See(frame, process);
    }
  }

  private static Task ReportedOnce()
  {
    var watch = new Watch();
    watch.After(0, "a");
    watch.After(9.9, "a");
    Equal(0, watch.Reports.Count, "reports before 10 s");
    watch.After(0.1, "a");
    var last = watch.After(3600, "a");
    Equal(new PictureStill("a", HandClock.Start), last, "the still picture");
    Equal(1, watch.Reports.Count, "reports");
    Equal(last, watch.Reports[0], "the report");
    return Task.CompletedTask;
  }

  private static Task StartsAgain()
  {
    var watch = new Watch();
    watch.After(0, "a");
    watch.After(9, "b");
    watch.After(9, "b", process: 2);
    var last = watch.After(9, "b", process: 2);
    Equal(0, watch.Reports.Count, "reports");
    Equal(HandClock.Start.AddSeconds(18), last.Since, "since");
    return Task.CompletedTask;
  }

  private static Task ReportedAgain()
  {
    var watch = new Watch();
    foreach (var frame in new[] { "a", "b", "a" })
    {
      watch.After(1, frame);
      watch.After(10, frame);
    }
    Equal("a b a", string.Join(" ", watch.Reports.Select(r => r.Frame)), "reports");
    return Task.CompletedTask;
  }

  private static async Task FailedCapture()
  {
    var watch = new Watch();
    var black = false;
    var frames = new Frames(
      _ => (black ? WindowCapture.RequirePicture(Picture(0)) : Picture(7), 1), watch.Still);

    using (var first = (await frames.Take(default)).Image) { }
    watch.Clock.Pass(6);
    black = true;
    await Fails<InvalidOperationException>(() => frames.Take(default));
    watch.Clock.Pass(6);
    Equal(0, watch.Reports.Count, "reports before the next Frame");
    black = false;
    var last = await frames.Take(default);
    last.Image.Dispose();
    Equal(HandClock.Start, last.Still.Since, "since");
    Equal(1, watch.Reports.Count, "reports");
  }

  private static Task AllBlack() =>
    Fails<InvalidOperationException>(() =>
    {
      WindowCapture.RequirePicture(Picture(0));
      return Task.CompletedTask;
    });

  /// <summary>A written-down hash: another process, on another day, gets the same one.</summary>
  private static Task StableHash()
  {
    using var picture = Picture(7);
    using var larger = new Mat(8, 8, MatType.CV_8UC3, new Scalar(7, 7, 7));
    using var part = new Mat(larger, new Rect(2, 2, picture.Width, picture.Height));
    using var other = Picture(8);
    Equal("71a86abeb617bd1d", Frames.Hash(picture), "the hash");
    Equal(Frames.Hash(picture), Frames.Hash(part), "the hash of the same pixels cut out of a larger picture");
    if (Frames.Hash(other) == Frames.Hash(picture)) throw new Exception("another picture has the same hash");
    return Task.CompletedTask;
  }

  private static Task NoInputLane()
  {
    foreach (var op in new[] { "stillPicture", "resizeWindow" })
    {
      if (!Parser.ArgTypes.ContainsKey(op)) throw new Exception($"{op} is not an op");
      if (GameOps.IsInput(op)) throw new Exception($"{op} is an input op");
    }
    return Task.CompletedTask;
  }

  private static async Task FoundByTitleAndProgram()
  {
    using var standIn = new StandIn();
    var hwnd = new GameWindow(standIn.Program).Handle();
    Equal(standIn.Process.Id, GameWindow.ProcessId(hwnd), "the window's process");
    await Fails<GameWindowNotFoundException>(() =>
      Task.FromResult(new GameWindow(standIn.Program with { Executable = "SomethingElse.exe" }).Handle()));
    await Fails<GameWindowNotFoundException>(() =>
      Task.FromResult(new GameWindow(standIn.Program with { WindowTitle = $"{standIn.Program.WindowTitle} no" }).Handle()));
  }

  private static async Task KnownProcess()
  {
    int id;
    using (var standIn = new StandIn())
    {
      id = standIn.Process.Id;
      Equal(new GameProcess(id, standIn.Process.StartTime), GameProcess.Of(id), "the process");
    }
    await Fails<GameWindowNotFoundException>(() => Task.FromResult(GameProcess.Of(id)));
  }

  private static async Task ResizeAndBack()
  {
    using var standIn = new StandIn();
    await new GameWindow(standIn.Program).Resize(TimeSpan.Zero, default);
    ExpectLarger(standIn.NextLine());
    Equal($"{StandIn.Width}x{StandIn.Height}", standIn.NextLine(), "the size afterwards");
  }

  private static async Task CancelledResize()
  {
    using var standIn = new StandIn();
    using var cancel = new CancellationTokenSource();
    var resize = new GameWindow(standIn.Program).Resize(Long, cancel.Token);
    ExpectLarger(standIn.NextLine());
    cancel.Cancel();
    await Fails<OperationCanceledException>(() => resize);
    Equal($"{StandIn.Width}x{StandIn.Height}", standIn.NextLine(), "the size afterwards");
  }

  private static async Task MinimizedWindow()
  {
    using var standIn = new StandIn(StandIn.Minimized);
    var window = new GameWindow(standIn.Program);
    await Fails<InvalidOperationException>(() => window.Resize(TimeSpan.Zero, default), "minimized");
    await Fails<InvalidOperationException>(
      () => Task.FromResult(WindowCapture.Capture(window, default)), "minimized");
  }

  private static Task StandInEnds()
  {
    var standIn = new StandIn();
    if (standIn.Process.HasExited) throw new Exception("the stand-in ended by itself");
    standIn.Dispose();
    if (!standIn.Process.HasExited) throw new Exception("the stand-in lives on");
    return Task.CompletedTask;
  }

  private static Mat Picture(int gray) => new(4, 6, MatType.CV_8UC3, new Scalar(gray, gray, gray));

  private static void ExpectLarger(string size)
  {
    var sides = size.Split('x').Select(int.Parse).ToList();
    if (sides[0] <= StandIn.Width || sides[1] <= StandIn.Height) throw new Exception($"resized to {size}");
  }

  private static void Equal<T>(T expected, T actual, string what)
  {
    if (!EqualityComparer<T>.Default.Equals(expected, actual))
      throw new Exception($"{what}: expected {expected}, got {actual}");
  }

  private static async Task Fails<TException>(Func<Task> call, string saying = "") where TException : Exception
  {
    try
    {
      await call();
    }
    catch (TException ex) when (ex.Message.Contains(saying))
    {
      return;
    }
    throw new Exception($"no {typeof(TException).Name} {saying}");
  }
}
