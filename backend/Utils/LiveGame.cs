namespace IdleonHelperBackend.Utils;

/// <summary>
/// Whether this backend has a game at all. Only the app's own backend start
/// passes `--live`. Without it nothing here may look for, click into, close or
/// start the game, so a test or a backend started by hand cannot reach the
/// real one, also on the PC where it runs. Off until Allow.
/// </summary>
internal static class LiveGame
{
  public const string Switch = "--live";

  private static bool _allowed;

  public static void Allow() => _allowed = true;

  /// <summary>Throws no-game-window in a backend without the live switch.</summary>
  public static void Require()
  {
    if (!_allowed)
      throw new GameWindowNotFoundException($"This backend has no game: it was not started with {Switch}");
  }
}
