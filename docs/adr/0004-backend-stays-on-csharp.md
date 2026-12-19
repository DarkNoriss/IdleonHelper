# The backend stays on C#

The process that captures the Game window, matches Targets and sends input stays a C# program (.NET 9, OpenCvSharp, Windows Graphics Capture), and is not rewritten in Rust or C++ or folded into the Bun main process through FFI. Nothing puts the language on the hot path: scripts already run in TypeScript on Bun, the capture API and the input API are the same Windows calls from any language, and OpenCvSharp runs the same native OpenCV code a native program would. The time of a step goes to setting up and tearing down a capture session per Frame, matching the whole Frame instead of a region, fixed delays around input, and round-trips. Those are the shape of the code, and they are fixed in C#.

This rests on reading the code. No timings were taken, so the numbers below are estimates.

## Considered Options

- **Rewrite in Rust or C++.** Rejected. It would win only the glue around the native calls (marshalling, JSON, garbage collection), estimated at well under a millisecond per step against a step that costs tens of milliseconds today and a few once capture stays warm. It would also win about 100 to 200 ms of process start, once per launch, and some tens of megabytes of memory. That does not pay for rewriting and re-proving capture, matching and input.
- **Call Windows and OpenCV from the Bun main process through FFI.** Rejected. It removes the message hop, roughly 0.1 to 0.3 ms per call, but a native crash or a slow match then takes the app and its window down with it, and the work would block the process that serves the UI.

## Consequences

- Speed work goes into the C# backend first: a capture session that stays warm, matching in a region, and fewer fixed delays.
- If start-up time or memory comes to matter, compiling the backend ahead of time (Native AOT) is the first thing to try, before a rewrite.
- The decision is reopened by measurements, not by taste: per-step timings, taken after that speed work, that show the C# glue as a real share of a step.
- The Game seam and its stdio protocol (ADR 0003) do not depend on this choice, so a later change of language would not touch the scripts.
