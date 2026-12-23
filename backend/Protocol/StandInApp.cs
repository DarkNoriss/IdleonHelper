using System.Diagnostics;
using IdleonHelperBackend.Utils;

namespace IdleonHelperBackend.Protocol;

/// <summary>
/// The stand-in for the app and its backend: this exe again, in a job of its
/// own as Bun puts a child process in, which starts one process the way Steam
/// is started. End closes that job, as the end of the app does.
/// </summary>
internal sealed class StandInApp : IDisposable
{
  public const string Switch = "--stand-in-app";

  private readonly StandInJob _all = new();
  private readonly StandInJob _app = new(mayLeave: true);
  private readonly Process _process;

  /// <summary>What it started, held so that its id stays its own.</summary>
  public Process Started { get; }

  public StandInApp()
  {
    _process = Process.Start(new ProcessStartInfo(Environment.ProcessPath!, [Switch])
    {
      UseShellExecute = false,
      CreateNoWindow = true,
      RedirectStandardInput = true,
      RedirectStandardOutput = true,
    })!;
    try
    {
      _all.Add(_process);
      _app.Add(_process);
      _process.StandardInput.WriteLine("go");
      Started = Process.GetProcessById(int.Parse(_process.StandardOutput.ReadLine()!));
      if (!_all.Holds(Started.SafeHandle))
      {
        Started.Kill();
        throw new Exception("what the stand-in app started is outside the check's job");
      }
    }
    catch
    {
      Dispose();
      throw;
    }
  }

  /// <summary>Ends the app and waits for its output to end, which it does only when nobody else has it.</summary>
  public void End()
  {
    _app.Dispose();
    _process.WaitForExit();
    if (_process.StandardOutput.ReadToEnd() != "") throw new Exception("the stand-in app said more");
  }

  public void Dispose()
  {
    _app.Dispose();
    _all.Dispose();
    _process.Dispose();
  }

  /// <summary>The stand-in app's main.</summary>
  public static int Run()
  {
    if (Console.In.ReadLine() == null) return 1;
    using var started = DetachedProcess.Start(Environment.ProcessPath!, StandIn.StayingChild);
    Console.WriteLine(started.Id);
    Thread.Sleep(Timeout.Infinite);
    return 0;
  }
}
