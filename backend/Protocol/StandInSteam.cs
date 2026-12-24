using System.Diagnostics;
using System.Runtime.InteropServices;
using IdleonHelperBackend.Utils;
using Microsoft.Win32.SafeHandles;

namespace IdleonHelperBackend.Protocol;

/// <summary>A Steam that is only values, for the checks: it starts nothing, and reads nothing of the real one.</summary>
internal sealed class MadeUpSteam : ISteam
{
  public bool IsInstalled { get; init; } = true;
  public bool IsRunning { get; init; } = true;
  public Func<bool> Running { get; init; } = () => false;
  public Func<bool> Updating { get; init; } = () => false;
  public int Starts { get; private set; }

  bool ISteam.GameIsRunning => Running();
  bool ISteam.GameIsUpdating => Updating();
  void ISteam.StartGame() => Starts++;
}

/// <summary>
/// The stand-in for `steam.exe`: this exe again, started the way Steam is,
/// which starts the stand-in program and ends. Both are in a job that ends with
/// the check. `Processes` sees only the program, not this Steam.
/// </summary>
internal sealed class StandInSteam : ISteam, IDisposable
{
  public const string Switch = "--stand-in-steam";
  private static readonly TimeSpan GoWithin = TimeSpan.FromSeconds(20);

  private readonly StandInJob _job = new();
  private Process? _steam;

  public GameProgram Program { get; }
  public ProgramProcesses Processes { get; }

  public StandInSteam()
  {
    var program = StandIn.NewProgram();
    Program = program with { SteamArguments = [Switch, program.WindowTitle] };
    Processes = new ProgramProcesses(Program.Executable, IsTheProgram);
  }

  public bool IsInstalled => true;
  public bool IsRunning => true;
  public bool GameIsRunning => false;
  public bool GameIsUpdating => false;

  public void StartGame()
  {
    using var go = Go(Program.WindowTitle);
    _steam = DetachedProcess.Start(Environment.ProcessPath!, Program.SteamArguments);
    // It starts nothing before the go, so the program is in the job too.
    _job.Add(_steam);
    go.Set();
    _steam.WaitForExit(GoWithin);
  }

  public void Dispose()
  {
    _job.Dispose();
    _steam?.Dispose();
  }

  private bool IsTheProgram(SafeProcessHandle process) =>
    _job.Holds(process) && GetProcessId(process) != _steam?.Id;

  /// <summary>The stand-in Steam's main.</summary>
  public static int Run(string title)
  {
    using var go = Go(title);
    if (!go.WaitOne(GoWithin)) return 1;
    using var program = StandIn.StartSelf(StandIn.Switch, title);
    program.StandardInput.WriteLine("go");
    return 0;
  }

  private static EventWaitHandle Go(string title) => new(false, EventResetMode.ManualReset, title);

  [DllImport("kernel32.dll")]
  private static extern int GetProcessId(SafeProcessHandle process);
}
