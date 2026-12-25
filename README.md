# IdleonHelper

IdleonHelper is a automated helper for the game Idleon.

It is an [Electrobun](https://electrobun.dev) app for Windows: a Bun main
process (`src/bun`) and a React view bundled by Vite (`src/mainview`), talking
over Electrobun's typed RPC, with a .NET backend (`backend/`) shipped inside the
bundle.

## Two Bun versions

- **The dev toolchain is Bun 1.5.0, pinned exactly.** It installs, runs Vite
  and the Electrobun CLI, tests, lints, formats and typechecks. No Node or pnpm
  is needed; `bunfig.toml` makes `bun run` start `vite` and `electrobun` on Bun
  even when Node is on `PATH`. The pin is `packageManager` in `package.json`, and
  `bun run typecheck` fails at once if a different Bun is running.
- **The app runs on Electrobun's own Bun** (1.4.4 at `electrobun` 2.0.8), and
  Electrobun's CLI bundles `src/bun` with that same Bun. It moves only when the
  `electrobun` pin moves.
- **`bun-types` is pinned exactly to the runtime Bun** (`1.4.4`), so the
  typecheck rejects Bun APIs the packaged app cannot run. Moving the
  `electrobun` pin means moving `bun-types` with it.

See [ADR 0001](docs/adr/0001-bun-canary-sole-js-toolchain.md),
[ADR 0002](docs/adr/0002-electrobun-replaces-electron.md) and
[ADR 0017](docs/adr/0017-bun-stable-dev-toolchain.md).

## Install

Install the pinned Bun:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-bun.ps1
```

The script downloads exactly the pinned build, checks its sha512 against the
npm registry and puts `bun.exe` in `%LOCALAPPDATA%\bun-pinned`. Add that folder
to your `PATH` ahead of any other Bun, and take an earlier
`%LOCALAPPDATA%\bun-canary` off it.

Then install the dependencies:

```bash
bun install
```

Its `postinstall` runs `electrobun prepare`, which generates Electrobun's devkit
in `.hutch/devkit` (gitignored).

## Development

Build the backend once first (it needs the .NET SDK); see [Build](#build).

```bash
# Vite with HMR for the view, plus electrobun dev --watch for the Bun side
bun dev

# The built view, no HMR
bun run start
```

The view's dev server is on port 5173. A second dev app on the same machine
sets its own port in `IDLEON_HELPER_VIEW_PORT`, for both commands: see
[docs/agents/dev-app.md](docs/agents/dev-app.md).

## Check

All of these must be green before a PR opens:

```bash
bun run typecheck     # pin check, then bun check
bun run test          # bun test (bun run test:watch to watch)
bun run build         # see Build
bun run lint:check    # bun lint
bun run format:check  # bun fmt --check
```

## What Research Auto gained

```bash
bun scripts/research-gain.ts <research folder> [raw Save]...
```

It prints what **Research Auto** really earned against the **Untouched layout**
over the same paid hours, next to the **Research forecast**, with a verdict after 336 and
after 720 paid hours. It only reads. The research folder is the app's
`%LOCALAPPDATA%\com.idleon.helper\<channel>\research`, with the kept Research
Cycles and forecasts. It starts from the Save before the first Research Cycle,
or from the oldest raw Save given; more Saves from between that one and the
first Research Cycle make the hours exact. It prints no names, no paths and no character. See
[#399](https://github.com/DarkNoriss/IdleonHelper/issues/399) for what each line
of the verdict means.

## What Construction Auto gained

```bash
bun scripts/construction-gain.ts <construction folder>
```

It prints the three rates of **Construction Auto** against the **Untouched
board**, weighted by the time between the Construction Cycles, with a verdict
after 7 days, 1,000 Ulti Cogs and 30 days. It also checks that Flags and
Buildings filled at the rates the rules say. It only reads. The construction
folder is the app's `%LOCALAPPDATA%\com.idleon.helper\<channel>\construction`.
It prints no names, no paths and no character. See
[#479](https://github.com/DarkNoriss/IdleonHelper/issues/479) for what the
verdicts mean.

## What Minehead Auto gained

```bash
bun scripts/minehead-gain.ts <minehead folder>
```

It prints the **Strength** now against that of the **Untouched upgrades** and of
the guide's order for the same **Mine Currency**, the **Opponents** beaten, the
**daily tries** played and lost, and the wins and the HP taken against what the
model expected. The verdict on the model comes after 30 games, those on buying
and playing after 30 days. More wins than expected are no gain: the chance at
START is a little low. It only reads. The minehead folder is the app's
`%LOCALAPPDATA%\com.idleon.helper\<channel>\minehead`. It prints no names, no
paths and no character. See
[#548](https://github.com/DarkNoriss/IdleonHelper/issues/548) for what the
verdicts mean.

## Build

```bash
# The gate build: typecheck, vite build, then an unpacked dev bundle in build/
bun run build

# The stable installer: typecheck, vite build, electrobun build --env=stable
bun run package

# Force a rebuild of the .NET backend into resources/backend
bun run build:backend
```

`dev`, `start`, `build` and `package` first run `scripts/ensure-backend.ts`,
which publishes the .NET backend into `resources/backend` (the bundle copies it
in) when it is missing or older than the sources under `backend/`. It needs the
.NET SDK on PATH.

Only the app itself starts the backend with `--live`. Started by hand or by a
test it has no game: it reads saved Frames, and every op that needs the Game
window, closes the game or starts it answers `no-game-window`.

`bun run package` writes `artifacts/win-x64-IdleonHelper-Setup.zip` (a
Setup.exe plus its payload). That zip is the only artefact; the `.tar.zst`,
`update.json` and checksum files beside it are ignored. The app installs under
`%LOCALAPPDATA%\com.idleon.helper\stable`.

Packaging is **local only**: nothing is uploaded, tagged or released until a new
update mechanism lands (ADR 0002).
