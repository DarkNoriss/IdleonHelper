namespace IdleonHelperBackend.Utils;

/// <summary>The one game a backend has: its window, its processes, and the Steam that starts it.</summary>
internal sealed record GameSeat(GameWindow Window, ProgramProcesses Processes, ISteam Steam);

/// <summary>
/// The game this backend has, if it has one at all. Only the app's own backend
/// start passes `--live`. Without it nothing here may look for, click into,
/// close or start the game, so a test or a backend started by hand cannot reach
/// the real one, also on the PC where it runs. None until Allow.
/// </summary>
internal static class LiveGame
{
  public const string Switch = "--live";

  private static GameSeat? _seat;

  /// <summary>Gives this backend the real game and the real Steam. No check calls it.</summary>
  public static void Allow() =>
    _seat = new GameSeat(
      new GameWindow(GameProgram.Idleon),
      new ProgramProcesses(GameProgram.Idleon.Executable),
      new InstalledSteam(GameProgram.Idleon));

  /// <summary>The game's window; throws no-game-window in a backend without the live switch.</summary>
  public static GameWindow Require() => RequireSeat().Window;

  /// <summary>All of the game, to close and start it; throws like Require.</summary>
  public static GameSeat RequireSeat() =>
    _seat ?? throw new GameWindowNotFoundException($"This backend has no game: it was not started with {Switch}");
}
