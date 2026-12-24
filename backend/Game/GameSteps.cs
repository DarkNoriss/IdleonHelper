using System.Diagnostics;
using System.Globalization;
using IdleonHelperBackend.Protocol;
using IdleonHelperBackend.Utils;

namespace IdleonHelperBackend.Game;

/// <summary>
/// How long each step of a close may take. Proposals of #460, not measured but
/// for Children: the child processes ended 0.9 s after the game (#458).
/// </summary>
internal sealed record CloseLimits(
  TimeSpan Ask, TimeSpan Force, TimeSpan Children, TimeSpan ForceChildren, TimeSpan SteamLetsGo)
{
  /// <summary>Their sum is in CLOSE_WORK_MS of game-control.ts, and finish-close.ts waits by them.</summary>
  public static readonly CloseLimits Live = new(
    TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(1.5), TimeSpan.FromSeconds(5),
    TimeSpan.FromSeconds(30));
}

/// <summary>
/// How a close went. AskTime is how long the game had to go by itself;
/// ForceTime, null when that was enough, how long the forcing took after it.
/// SteamStillCounts is what Steam's Running said when the wait for it ended.
/// </summary>
internal sealed record ClosedGame(
  TimeSpan AskTime, TimeSpan? ForceTime, int ForcedChildren, TimeSpan SteamTime, bool SteamStillCounts);

/// <summary>
/// Closes the Frozen game of a proof: that process, with that Frame, and no
/// other. Whatever is not as the proof says leaves the game alone. Once it has
/// asked the game to close it goes on to the end, also when cancelled: half a
/// close leaves a process without a window behind.
/// </summary>
internal sealed class GameCloser(
  GameWindow window,
  ProgramProcesses processes,
  ISteam steam,
  Func<CancellationToken, Task<(string Frame, int ProcessId)>> look,
  CloseLimits limits)
{
  public async Task<ClosedGame> Close(GameProcess proven, string frame, CancellationToken ct)
  {
    if (!steam.IsInstalled)
      throw new ProtocolException(ErrorCodes.SteamMissing, "Steam is not installed, so it could not start the game again");
    var hwnd = window.Handle();
    using var game = Hold(GameWindow.ProcessId(hwnd));
    if (!GameProcess.Of(game.Id).IsSameStart(proven))
      throw new ProtocolException(ErrorCodes.OtherProcess, $"The game is process {game.Id} now, not the one of the proof");
    await LastLook(game.Id, frame, ct);
    ct.ThrowIfCancellationRequested();

    // From here on the close is finished, whatever is cancelled.
    var clock = Stopwatch.StartNew();
    Log.Info($"closing the game (process {game.Id})");
    GameWindow.AskToClose(hwnd);
    var ended = await Until(() => game.HasEnded, limits.Ask);
    // When the app quits, the backend has little time left once the game itself
    // is gone: its children get a short one, and are not waited for longer.
    var gone = ended && await Until(() => IsGone(game), limits.Children);
    var askTime = clock.Elapsed;
    TimeSpan? forceTime = null;
    var forcedChildren = 0;
    if (!gone)
    {
      Log.Warn($"{(ended ? "a child process of the game" : "the game")} is still there {Seconds(askTime)} after it was asked to close; forcing it");
      if (!ended)
      {
        game.End();
        ended = await Until(() => game.HasEnded, limits.Force);
        gone = ended && await Until(() => IsGone(game), limits.Children);
      }
      if (!gone)
      {
        forcedChildren = EndChildren(game.Id);
        gone = await Until(() => IsGone(game), limits.ForceChildren);
      }
      forceTime = clock.Elapsed - askTime;
      if (!gone)
        throw new ProtocolException(ErrorCodes.NotClosed, $"The game is still there {Seconds(forceTime.Value)} after it was forced");
    }
    Log.Info($"the game is closed after {Seconds(clock.Elapsed)}");

    // The game is closed by now, so a cancel only ends this wait.
    clock.Restart();
    var letGo = await Until(() => !steam.GameIsRunning, limits.SteamLetsGo, ct);
    if (!letGo) Log.Warn($"Steam still counts the game as running after {Seconds(clock.Elapsed)}");
    return new ClosedGame(askTime, forceTime, forcedChildren, clock.Elapsed, !letGo);
  }

  private HeldProcess Hold(int id)
  {
    try
    {
      return processes.Hold(id) ?? throw new GameWindowNotFoundException($"The Game window's process {id} is gone");
    }
    catch (UnauthorizedAccessException ex)
    {
      throw new ProtocolException(ErrorCodes.NoRights, $"{ex.Message}: the game runs with more rights than the app");
    }
  }

  private async Task LastLook(int processId, string frame, CancellationToken ct)
  {
    (string Frame, int ProcessId) seen;
    try
    {
      seen = await look(ct);
    }
    catch (InvalidOperationException ex) when (!ct.IsCancellationRequested)
    {
      throw new ProtocolException(ErrorCodes.OtherFrame, $"The last look got no Frame: {ex.Message}");
    }
    if (seen.ProcessId != processId)
      throw new ProtocolException(ErrorCodes.OtherProcess, $"The last look saw process {seen.ProcessId}, not {processId}");
    if (seen.Frame != frame)
      throw new ProtocolException(ErrorCodes.OtherFrame, "The picture is not the one of the proof any more");
  }

  /// <summary>By the processes, not the window: a Frozen game loses its window first (#458).</summary>
  private bool IsGone(HeldProcess game) => game.HasEnded && processes.ChildrenOf(game.Id).Count == 0;

  private int EndChildren(int parentId)
  {
    var ended = 0;
    foreach (var child in processes.ChildrenOf(parentId))
    {
      try
      {
        using var held = processes.Hold(child.Id);
        if (held == null) continue;
        held.End();
        ended++;
      }
      catch (UnauthorizedAccessException ex)
      {
        Log.Warn(ex.Message);
      }
    }
    return ended;
  }

  /// <summary>Looks until it is so, the limit is over or `ct` ends the wait; answers whether it is so.</summary>
  private static async Task<bool> Until(Func<bool> isSo, TimeSpan limit, CancellationToken ct = default)
  {
    var clock = Stopwatch.StartNew();
    while (!isSo())
    {
      if (clock.Elapsed >= limit || ct.IsCancellationRequested) return false;
      await Task.Delay(GameSteps.LookEvery, CancellationToken.None);
    }
    return true;
  }

  private static string Seconds(TimeSpan time) => GameSteps.Seconds(time);
}

/// <summary>How long each step of a start may take. Proposals of #460, not measured.</summary>
internal sealed record StartLimits(TimeSpan Process, TimeSpan ProcessAfterSteam, TimeSpan Update, TimeSpan Window)
{
  /// <summary>Their longest sum is in START_WORK_MS of game-control.ts.</summary>
  public static readonly StartLimits Live = new(
    TimeSpan.FromSeconds(60), TimeSpan.FromMinutes(3), TimeSpan.FromMinutes(15), TimeSpan.FromSeconds(30));
}

/// <summary>
/// A start of the game: its process, how long after asking Steam the process
/// and the window were there, and what Steam was doing.
/// </summary>
internal sealed record StartedGame(
  GameProcess Process, TimeSpan ProcessTime, TimeSpan WindowTime, bool SteamWasRunning, bool SteamUpdated);

/// <summary>
/// Asks Steam for the game and waits until its process and its window are
/// there. It never answers Steam: when Steam asks something no process comes,
/// and that is a failed step.
/// </summary>
internal sealed class GameStarter(
  GameWindow window, ProgramProcesses processes, ISteam steam, StartLimits limits, TimeProvider clock)
{
  public async Task<StartedGame> Start(CancellationToken ct)
  {
    if (!steam.IsInstalled) throw new ProtocolException(ErrorCodes.SteamMissing, "Steam is not installed");
    if (processes.All().Count > 0)
      throw new ProtocolException(ErrorCodes.AlreadyRunning, "The game runs already; it is not started again");
    var steamWasRunning = steam.IsRunning;
    ct.ThrowIfCancellationRequested();

    Log.Info(steamWasRunning ? "asking Steam to start the game" : "Steam does not run; starting it with the game");
    var asked = clock.GetTimestamp();
    steam.StartGame();
    var updated = await WaitForProcess(steamWasRunning, asked, ct);
    var processTime = clock.GetElapsedTime(asked);
    Log.Info($"the game's process is there after {GameSteps.Seconds(processTime)}");
    var process = await WaitForWindow(ct);
    var windowTime = clock.GetElapsedTime(asked);
    Log.Info($"the Game window is there after {GameSteps.Seconds(windowTime)}");
    return new StartedGame(process, processTime, windowTime, steamWasRunning, updated);
  }

  /// <summary>
  /// Waits for the game's process; answers whether Steam updated it first. Time
  /// in which Steam updates has a limit of its own, and after it the usual one
  /// starts again.
  /// </summary>
  private async Task<bool> WaitForProcess(bool steamWasRunning, long asked, CancellationToken ct)
  {
    var usual = steamWasRunning ? limits.Process : limits.ProcessAfterSteam;
    var since = asked;
    var updated = false;
    while (processes.All().Count == 0)
    {
      if (steam.GameIsUpdating)
      {
        updated = true;
        since = clock.GetTimestamp();
        if (clock.GetElapsedTime(asked) >= limits.Update)
          throw new ProtocolException(ErrorCodes.NoProcess,
            $"Steam is still updating the game after {GameSteps.Seconds(limits.Update)}");
      }
      else if (clock.GetElapsedTime(since) >= usual)
      {
        throw new ProtocolException(ErrorCodes.NoProcess,
          $"Steam did not start the game within {GameSteps.Seconds(usual)}; it may be asking something");
      }
      await Task.Delay(GameSteps.LookEvery, ct);
    }
    return updated;
  }

  private async Task<GameProcess> WaitForWindow(CancellationToken ct)
  {
    var since = clock.GetTimestamp();
    while (true)
    {
      try
      {
        return GameProcess.Of(GameWindow.ProcessId(window.Handle()));
      }
      catch (GameWindowNotFoundException)
      {
        if (clock.GetElapsedTime(since) >= limits.Window)
          throw new ProtocolException(ErrorCodes.NoWindow,
            $"The game's process showed no window within {GameSteps.Seconds(limits.Window)}");
      }
      await Task.Delay(GameSteps.LookEvery, ct);
    }
  }
}

internal static class GameSteps
{
  public static readonly TimeSpan LookEvery = TimeSpan.FromMilliseconds(100);

  public static string Seconds(TimeSpan time) =>
    string.Create(CultureInfo.InvariantCulture, $"{time.TotalSeconds:0.0} s");
}
