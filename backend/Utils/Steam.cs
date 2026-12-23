using System.Diagnostics;
using Microsoft.Win32;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// What the backend knows of Steam and asks of it. It only reads and starts:
/// nothing here answers a question of Steam's or clicks in it. The checks hand
/// in one of their own, so they never read or start the real one.
/// </summary>
internal interface ISteam
{
  /// <summary>Whether Steam is installed, so that it could start the game.</summary>
  bool IsInstalled { get; }

  /// <summary>Whether Steam itself runs.</summary>
  bool IsRunning { get; }

  /// <summary>Whether Steam still counts the game as running.</summary>
  bool GameIsRunning { get; }

  /// <summary>Whether Steam is updating the game.</summary>
  bool GameIsUpdating { get; }

  /// <summary>Asks Steam to start the game, starting Steam too if it has to.</summary>
  void StartGame();
}

/// <summary>The Steam installed for this Windows user, by its registry keys. Only LiveGame makes one.</summary>
internal sealed class InstalledSteam(GameProgram program) : ISteam
{
  private const string Key = @"Software\Valve\Steam";
  private const string AppKey = $@"{Key}\Apps\{GameProgram.IdleonAppId}";

  public bool IsInstalled => Executable() != null;

  public bool IsRunning
  {
    get
    {
      var executable = Executable();
      if (executable == null) return false;
      using var self = Process.GetCurrentProcess();
      var processes = Process.GetProcessesByName(Path.GetFileNameWithoutExtension(executable));
      try
      {
        // Another Windows user's Steam does not start our game.
        return processes.Any(p => p.SessionId == self.SessionId);
      }
      finally
      {
        foreach (var process in processes) process.Dispose();
      }
    }
  }

  public bool GameIsRunning => IsSet("Running");

  public bool GameIsUpdating => IsSet("Updating");

  public void StartGame() =>
    DetachedProcess.Start(
      Executable() ?? throw new FileNotFoundException("Steam is not installed"), program.SteamArguments).Dispose();

  private static string? Executable()
  {
    using var key = Registry.CurrentUser.OpenSubKey(Key);
    return key?.GetValue("SteamExe") is string path && File.Exists(path) ? Path.GetFullPath(path) : null;
  }

  private static bool IsSet(string name)
  {
    using var key = Registry.CurrentUser.OpenSubKey(AppKey);
    return key?.GetValue(name) is int value && value != 0;
  }
}
