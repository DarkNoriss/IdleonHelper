using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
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

  /// <summary>
  /// Every check, in parts: `--check-restart` runs them all, `--check-restart
  /// &lt;part&gt;` one part, and `--check-restart parts` names the parts. The parts
  /// are for the test suite, where one test a part keeps each test short.
  /// </summary>
  private static readonly (string part, (string name, Func<Task> check)[] checks)[] Parts =
    [
      ("picture",
      [
        ("a picture still for 10 s is reported once", ReportedOnce),
        ("another picture, or another process, starts the 10 s again", StartsAgain),
        ("a picture seen again later is reported again", ReportedAgain),
        ("every Frame counts, and a failed capture is no Frame", FailedCapture),
        ("an all-black picture is an error", AllBlack),
        ("equal pictures have one hash in every process", StableHash),
        ("the new ops use no input lane", NoInputLane),
      ]),
      ("window",
      [
        ("the window is found by its title and its program", FoundByTitleAndProgram),
        ("the process is known by its id and start time", KnownProcess),
        ("a resize makes the window larger and puts it back", ResizeAndBack),
        ("a cancelled resize puts the window back", CancelledResize),
        ("a minimized window gives no Frame and is not resized", MinimizedWindow),
        ("a window at its size is left alone", FitLeftAlone),
        ("a maximized window is restored to its size", MaximizedWindow),
        ("a window that keeps another size is no Frame when no picture shows in it", StaysLargeWindow),
        ("the stand-in ends with its job", StandInEnds),
      ]),
      ("close",
      [
        ("a game that closes when asked is not forced, and its child is gone too", AskedAndGone),
        ("a game that stays when it is asked is forced", Forced),
        ("a child process that is left is ended", ChildEnded),
        ("a child process that is left waits for no other limit", ChildEndedSoon),
      ]),
      ("close-refused",
      [
        ("a game that is not the one of the proof is not touched", NotTheProof),
        ("a game this process may not end is not touched", NoRights),
        ("a cancel before the close leaves the game alone", CancelledBefore),
        ("a cancel does not stop a close that has begun", CancelledWithin),
        ("a close waits for Steam to let go, up to its limit or a cancel", SteamLetsGo),
        ("a close that fails after a cancel says so", FailureAfterCancel),
      ]),
      ("start",
      [
        ("Steam starts the game, and its process and window are found", StartedThroughSteam),
        ("a start without Steam, or of a game that is there, starts nothing", NotStarted),
        ("Steam that starts nothing has 60 s, or 3 min when it did not run", NoProcess),
        ("an update of Steam's has 15 min, and the usual limit starts after it", SteamUpdates),
        ("a process without a window is a failed start", NoWindow),
        ("a cancelled start stops waiting", CancelledStart),
        ("what is started outlives the app and holds none of its output", OutlivesTheApp),
        ("close and start are refused without the live switch", NoLiveSwitch),
      ]),
    ];

  public static async Task<int> Run(string? part = null)
  {
    if (part == "parts")
    {
      foreach (var (name, _) in Parts)
      {
        Console.WriteLine(name);
      }
      return 0;
    }

    var checks = Parts.Where(p => part is null || p.part == part).SelectMany(p => p.checks).ToArray();
    if (checks.Length == 0)
    {
      Console.WriteLine($"FAIL no part of the restart check is named \"{part}\"");
      return 1;
    }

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
    foreach (var op in new[] { "stillPicture", "resizeWindow", "closeGame", "startGame" })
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

  private static Task FitLeftAlone()
  {
    using var standIn = new StandIn();
    var window = new GameWindow(standIn.Program);
    // It opens at the size for 100 % display scaling. This PC may use another.
    var (width, height) = GameWindow.FitSize(GameWindow.Dpi(window.Handle()));
    if ((width, height) != (StandIn.Width, StandIn.Height))
    {
      window.Fitted(default);
      Equal($"{width}x{height}", standIn.NextLine(), "the size on this display");
    }
    window.Fitted(default);
    standIn.ExpectNotAsked();
    return Task.CompletedTask;
  }

  private static async Task MaximizedWindow()
  {
    using var standIn = new StandIn(StandIn.Maximized);
    var window = new GameWindow(standIn.Program);
    if (!IsZoomed(window.Handle())) throw new Exception("the stand-in is not maximized");
    using var cancel = new CancellationTokenSource();
    cancel.Cancel();
    await Fails<OperationCanceledException>(() => Task.FromResult(window.Fitted(cancel.Token)));
    if (!IsZoomed(window.Handle())) throw new Exception("a cancelled call restored the window");

    var hwnd = window.Fitted(default);
    if (IsZoomed(hwnd)) throw new Exception("the window is still maximized");
    GetWindowRect(hwnd, out var r);
    Equal(GameWindow.FitSize(GameWindow.Dpi(hwnd)), (r.Right - r.Left, r.Bottom - r.Top), "the size");
  }

  private static async Task StaysLargeWindow()
  {
    using var standIn = new StandIn(StandIn.StaysLarge);
    var window = new GameWindow(standIn.Program);
    window.Fitted(default);
    await Fails<InvalidOperationException>(
      () => Task.FromResult(WindowCapture.Capture(window, default)), "all-black");
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct WindowEdges
  {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  [DllImport("user32.dll")]
  private static extern bool IsZoomed(IntPtr hwnd);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hwnd, out WindowEdges rect);

  private static Task StandInEnds()
  {
    var standIn = new StandIn();
    if (standIn.Process.HasExited) throw new Exception("the stand-in ended by itself");
    standIn.Dispose();
    if (!standIn.Process.HasExited) throw new Exception("the stand-in lives on");
    return Task.CompletedTask;
  }

  /// <summary>No limit runs out.</summary>
  private static readonly CloseLimits Patient = new(Long, Long, Long, Long, Long);
  private static readonly TimeSpan Short = TimeSpan.FromSeconds(0.2);
  private const string ProofFrame = "proof";

  /// <summary>Closes the stand-in as the proof names it; the Frame of the last look is handed in.</summary>
  private static Task<ClosedGame> Close(
    StandIn standIn, CloseLimits? limits = null, ISteam? steam = null, GameProgram? program = null,
    GameProcess? proven = null, Func<CancellationToken, Task<(string, int)>>? look = null, CancellationToken ct = default) =>
    new GameCloser(
      new GameWindow(program ?? standIn.Program), standIn.Processes, steam ?? new MadeUpSteam(),
      look ?? (_ => Task.FromResult((ProofFrame, standIn.Process.Id))), limits ?? Patient)
    .Close(proven ?? GameProcess.Of(standIn.Process.Id), ProofFrame, ct);

  private static void ExpectGone(StandIn standIn)
  {
    if (!standIn.Process.HasExited) throw new Exception("the stand-in is still there");
    Equal(0, standIn.Processes.All().Count, "processes left");
  }

  private static async Task AskedAndGone()
  {
    using var standIn = new StandIn(StandIn.Child);
    Equal(2, standIn.Processes.All().Count, "processes before");
    Equal(1, standIn.Processes.ChildrenOf(standIn.Process.Id).Count, "children before");
    var closed = await Close(standIn);
    ExpectGone(standIn);
    Equal((null, 0, false), (closed.ForceTime, closed.ForcedChildren, closed.SteamStillCounts), "forced");
    Equal(0, standIn.Process.ExitCode, "exit code");
  }

  private static async Task Forced()
  {
    foreach (var way in new[] { StandIn.StaysOn, StandIn.Ignores })
    {
      using var standIn = new StandIn(StandIn.Child, way);
      var closed = await Close(standIn, Patient with { Ask = Short });
      ExpectGone(standIn);
      Equal(StandIn.Asked, standIn.NextLine(), $"{way}: first");
      if (closed.AskTime < Short || closed.ForceTime == null) throw new Exception($"{way}: {closed}");
      Equal(0, closed.ForcedChildren, $"{way}: forced children");
    }
  }

  private static async Task ChildEnded()
  {
    foreach (var options in new[] { new[] { StandIn.ChildThatStays }, [StandIn.ChildThatStays, StandIn.StaysOn] })
    {
      using var standIn = new StandIn(options);
      var closed = await Close(standIn, Patient with { Ask = Short, Force = Short, Children = Short });
      ExpectGone(standIn);
      Equal(1, closed.ForcedChildren, "forced children");
    }
  }

  /// <summary>
  /// Once the game itself is gone, asked or forced: the limits for that must
  /// not run out before its child is ended, because the backend of an app that
  /// quits does not live that long.
  /// </summary>
  private static async Task ChildEndedSoon()
  {
    using (var standIn = new StandIn(StandIn.ChildThatStays))
    {
      var closed = await Close(standIn, Patient with { Children = Short });
      ExpectGone(standIn);
      Equal(1, closed.ForcedChildren, "forced children, asked");
      if (closed.AskTime >= Long) throw new Exception($"the whole limit of the ask ran out: {closed}");
    }
    using (var standIn = new StandIn(StandIn.ChildThatStays, StandIn.StaysOn))
    {
      var closed = await Close(standIn, Patient with { Ask = Short, Children = Short });
      ExpectGone(standIn);
      Equal(1, closed.ForcedChildren, "forced children, forced");
      if (closed.ForceTime >= Long) throw new Exception($"the whole limit of the force ran out: {closed}");
    }
  }

  private static async Task NotTheProof()
  {
    using var standIn = new StandIn();
    var process = GameProcess.Of(standIn.Process.Id);
    var refusals = new (string code, Func<Task> close)[]
    {
      (ErrorCodes.SteamMissing, () => Close(standIn, steam: new MadeUpSteam { IsInstalled = false })),
      (ErrorCodes.OtherProcess, () => Close(standIn, proven: process with { Id = process.Id + 1 })),
      (ErrorCodes.OtherProcess, () => Close(standIn, proven: process with { StartedAt = process.StartedAt.AddMilliseconds(1) })),
      (ErrorCodes.OtherProcess, () => Close(standIn, look: _ => Task.FromResult((ProofFrame, process.Id + 1)))),
      (ErrorCodes.OtherFrame, () => Close(standIn, look: _ => Task.FromResult(("another", process.Id)))),
      (ErrorCodes.OtherFrame, () => Close(standIn, look: _ => throw new InvalidOperationException("all black"))),
    };
    foreach (var (code, close) in refusals)
    {
      await Refused(code, close);
      standIn.ExpectNotAsked();
    }
    await Fails<GameWindowNotFoundException>(() =>
      Close(standIn, program: standIn.Program with { Executable = "SomethingElse.exe" }));
    standIn.ExpectNotAsked();
  }

  private static async Task NoRights()
  {
    // A shell that runs as administrator may hand down the right to open everything.
    try
    {
      Process.LeaveDebugMode();
    }
    catch (Win32Exception)
    {
      // Without that right there is nothing to leave.
    }
    using var standIn = new StandIn(StandIn.Guarded);
    await Refused(ErrorCodes.NoRights, () => Close(standIn));
    standIn.ExpectNotAsked();
  }

  private static async Task CancelledBefore()
  {
    using var standIn = new StandIn();
    using var cancel = new CancellationTokenSource();
    await Fails<OperationCanceledException>(() => Close(standIn, ct: cancel.Token, look: _ =>
    {
      cancel.Cancel();
      return Task.FromResult((ProofFrame, standIn.Process.Id));
    }));
    standIn.ExpectNotAsked();
  }

  private static async Task CancelledWithin()
  {
    using var standIn = new StandIn(StandIn.Waits);
    using var cancel = new CancellationTokenSource();
    var close = Close(standIn, ct: cancel.Token);
    Equal(StandIn.Asked, standIn.NextLine(), "first");
    cancel.Cancel();
    standIn.LetClose();
    await close;
    ExpectGone(standIn);
  }

  private static async Task SteamLetsGo()
  {
    var looks = 0;
    using (var standIn = new StandIn())
    {
      var closed = await Close(standIn, steam: new MadeUpSteam { Running = () => ++looks < 3 });
      Equal((3, false), (looks, closed.SteamStillCounts), "Steam that lets go");
    }
    using (var standIn = new StandIn())
    {
      var closed = await Close(standIn, Patient with { SteamLetsGo = Short }, new MadeUpSteam { Running = () => true });
      Equal(true, closed.SteamStillCounts, "Steam that does not let go");
    }
    using (var standIn = new StandIn())
    {
      using var cancel = new CancellationTokenSource();
      var closed = await Close(standIn, ct: cancel.Token, steam: new MadeUpSteam
      {
        Running = () =>
        {
          cancel.Cancel();
          return true;
        },
      });
      Equal(true, closed.SteamStillCounts, "a cancel while Steam holds on");
      ExpectGone(standIn);
    }
  }

  private static async Task FailureAfterCancel()
  {
    var replies = new DispatcherCheck.Replies();
    Output.Attach(replies);
    var begun = new TaskCompletionSource();
    var dispatcher = new Dispatcher(default, async (_, _, ct) =>
    {
      begun.SetResult();
      await Task.Delay(Timeout.Infinite, ct).ContinueWith(_ => { });
      throw new ProtocolException(ErrorCodes.NotClosed, "still there");
    }, GameOps.IsInput, new InputLane());
    dispatcher.Accept("""{"id":"close","runId":"run-1","op":"startGame","deadlineMs":60000}""");
    await begun.Task;
    dispatcher.Accept("""{"cancel":"run-1"}""");
    await replies.WaitFor(1);
    replies.ExpectError("close", ErrorCodes.NotClosed);
  }

  private static async Task StartedThroughSteam()
  {
    using var steam = new StandInSteam();
    var window = new GameWindow(steam.Program);
    var started = await new GameStarter(
      window, steam.Processes, steam, new StartLimits(Long, Long, Long, Long), TimeProvider.System).Start(default);
    Equal(GameProcess.Of(GameWindow.ProcessId(window.Handle())), started.Process, "the process");
    Equal(started.Process.Id, steam.Processes.All().Single().Id, "the one process");
    Equal((true, false), (started.SteamWasRunning, started.SteamUpdated), "Steam");
    if (started.WindowTime < started.ProcessTime) throw new Exception($"the window came first: {started}");
  }

  /// <summary>A start that only asks a made-up Steam, with the real limits on a clock handed in.</summary>
  private static Task<StartedGame> StartWith(
    MadeUpSteam steam, TimeProvider? clock = null, StandIn? standIn = null, Func<bool>? isThere = null,
    GameProgram? program = null, CancellationToken ct = default)
  {
    program ??= standIn?.Program ?? StandIn.NewProgram();
    var processes = new ProgramProcesses(
      StandIn.NewProgram().Executable, p => standIn != null && (isThere?.Invoke() ?? true) && standIn.Holds(p));
    return new GameStarter(new GameWindow(program), processes, steam, StartLimits.Live, clock ?? new HandClock()).Start(ct);
  }

  private static async Task NotStarted()
  {
    var steam = new MadeUpSteam { IsInstalled = false };
    await Refused(ErrorCodes.SteamMissing, () => StartWith(steam));
    Equal(0, steam.Starts, "starts without Steam");
    using var standIn = new StandIn();
    steam = new MadeUpSteam();
    await Refused(ErrorCodes.AlreadyRunning, () => StartWith(steam, standIn: standIn));
    Equal(0, steam.Starts, "starts of a game that is there");
  }

  private static async Task NoProcess()
  {
    foreach (var (isRunning, limit) in new[] { (true, 60), (false, 180) })
    {
      var clock = new HandClock();
      var steam = new MadeUpSteam
      {
        IsRunning = isRunning,
        Updating = () =>
        {
          clock.Pass(20);
          return false;
        },
      };
      await Refused(ErrorCodes.NoProcess, () => StartWith(steam, clock));
      Equal(HandClock.Start.AddSeconds(limit), clock.GetUtcNow(), $"given up, Steam running {isRunning}");
      Equal(1, steam.Starts, "starts");
    }
  }

  private static async Task SteamUpdates()
  {
    var clock = new HandClock();
    await Refused(ErrorCodes.NoProcess, () => StartWith(new MadeUpSteam
    {
      Updating = () =>
      {
        clock.Pass(300);
        return true;
      },
    }, clock));
    Equal(HandClock.Start.AddMinutes(15), clock.GetUtcNow(), "given up on the update");

    // The update takes 10 min; the game is there 40 s after it.
    using var standIn = new StandIn();
    clock = new HandClock();
    var looks = 0;
    var started = await StartWith(new MadeUpSteam
    {
      Updating = () =>
      {
        looks++;
        clock.Pass(looks == 1 ? 600 : 20);
        return looks == 1;
      },
    }, clock, standIn, isThere: () => looks == 3);
    Equal((true, TimeSpan.FromSeconds(640)), (started.SteamUpdated, started.ProcessTime), "the update and the process");
  }

  private static async Task NoWindow()
  {
    using var standIn = new StandIn();
    var clock = new HandClock();
    var steam = new MadeUpSteam();
    await Refused(ErrorCodes.NoWindow, () => StartWith(
      steam, new PassingClock(clock), standIn, isThere: () => steam.Starts > 0, program: StandIn.NewProgram()));
    if (clock.GetUtcNow() < HandClock.Start.AddSeconds(30)) throw new Exception("given up before 30 s");
  }

  /// <summary>Moves the clock 5 s at each look at it.</summary>
  private sealed class PassingClock(HandClock clock) : TimeProvider
  {
    public override long TimestampFrequency => clock.TimestampFrequency;
    public override long GetTimestamp()
    {
      clock.Pass(5);
      return clock.GetTimestamp();
    }
  }

  private static async Task CancelledStart()
  {
    using var cancel = new CancellationTokenSource();
    var steam = new MadeUpSteam
    {
      Updating = () =>
      {
        cancel.Cancel();
        return true;
      },
    };
    await Fails<OperationCanceledException>(() => StartWith(steam, ct: cancel.Token));
    Equal(1, steam.Starts, "starts");
  }

  private static Task OutlivesTheApp()
  {
    using var app = new StandInApp();
    app.End();
    if (app.Started.HasExited) throw new Exception("it ended with the app");
    return Task.CompletedTask;
  }

  /// <summary>This check never has the live switch, so were the wall broken there would still be no game here.</summary>
  private static async Task NoLiveSwitch()
  {
    await Fails<GameWindowNotFoundException>(() => GameOps.Run("startGame", new StartGameArgs(), default), LiveGame.Switch);
    await Fails<GameWindowNotFoundException>(
      () => GameOps.Run("closeGame", new CloseGameArgs(new GameProcessDto(int.MaxValue, 0), ""), default), LiveGame.Switch);
  }

  private static async Task Refused(string code, Func<Task> call)
  {
    try
    {
      await call();
    }
    catch (ProtocolException ex) when (ex.Code == code)
    {
      return;
    }
    throw new Exception($"not refused with {code}");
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
