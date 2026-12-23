namespace IdleonHelperBackend.Utils;

/// <summary>
/// The game this backend has, if it has one at all. Only the app's own backend
/// start passes `--live`. Without it nothing here may look for, click into,
/// close or start the game, so a test or a backend started by hand cannot reach
/// the real one, also on the PC where it runs. None until Allow.
/// </summary>
internal static class LiveGame
{
  public const string Switch = "--live";

  private static GameWindow? _window;

  public static void Allow(GameProgram program) => _window = new GameWindow(program);

  /// <summary>The game's window; throws no-game-window in a backend without the live switch.</summary>
  public static GameWindow Require() =>
    _window ?? throw new GameWindowNotFoundException($"This backend has no game: it was not started with {Switch}");
}
