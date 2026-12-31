using System.Runtime.Versioning;
using System.Text;
using IdleonHelperBackend.Protocol;
using IdleonHelperBackend.Utils;

[assembly: SupportedOSPlatform("windows10.0.19041.0")]

// The backend is a console app speaking the stdio protocol (ADR 0003):
// requests and cancels on stdin, replies and log events on stdout, one JSON
// message per line. stderr is left for crashes and native noise. A closed
// stdin ends the process. Only the app starts it with `--live`; without that
// switch it has no game and still reads saved Frames.

if (args is ["--check-fixtures", var fixturesDir])
{
  return FixtureCheck.Run(fixturesDir);
}

if (args is ["--check-dispatcher"])
{
  return await DispatcherCheck.Run();
}

if (args is ["--check-dpi"])
{
  return DpiCheck.Run();
}

if (args is ["--check-vision"])
{
  return VisionCheck.Run();
}

if (args is ["--check-restart"])
{
  return await RestartCheck.Run();
}

if (args is ["--check-restart", var restartPart])
{
  return await RestartCheck.Run(restartPart);
}

if (StandIn.Run(args) is { } standInExit)
{
  return standInExit;
}

var live = args is [LiveGame.Switch];
if (live) LiveGame.Allow();

Output.Attach(Console.OpenStandardOutput());
// Anything else that writes to the console lands on stderr, never in the protocol.
Console.SetOut(Console.Error);

using var shutdown = new CancellationTokenSource();
var dispatcher = Dispatcher.ForGame(shutdown.Token);

Log.Info(live ? "backend ready" : $"backend ready, without a game (no {LiveGame.Switch})");

using (var stdin = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)))
{
  while (await stdin.ReadLineAsync() is { } line)
  {
    dispatcher.Accept(line);
  }
}

shutdown.Cancel();
await dispatcher.DrainAsync().WaitAsync(TimeSpan.FromSeconds(2)).ContinueWith(_ => { });
return 0;
