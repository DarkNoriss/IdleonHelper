# The dev toolchain moves from the Bun canary to Bun 1.5.0 stable

Supersedes ADR 0001's choice of the canary channel; the rest of ADR 0001 (Bun as the only JS toolchain, `bun test`, `bun lint`, `bun fmt`, no Node or pnpm) stands. We took the canary only for the built-in `check`, `lint` and `fmt`, and Bun 1.5.0 (released 2026-12-18) ships all three as stable, so the reason for tracking a pre-release is gone. The toolchain is pinned exactly to `bun@1.5.0` in `packageManager`, enforced by the revision check in `scripts/check-bun.ts`, and moved deliberately, as the canary was: we do not track "latest stable", so the gate does not drift under us.

## Consequences

- This covers the dev toolchain only (install, Vite, the Electrobun CLI, `bun test`, `bun lint`, `bun fmt`, `bun check`, the typecheck). The packaged app still runs on Electrobun's own Bun (1.4.4 at `electrobun` 2.0.8), which Electrobun will not let us override, so there are still two Bun versions: 1.5.0 for the toolchain and Electrobun's for the app. The runtime Bun moves only when the `electrobun` pin moves.
- `bun-types` stays pinned exactly to the runtime Bun, not to the toolchain, so the typecheck rejects Bun APIs newer than the runtime. Moving the `electrobun` pin means moving `bun-types` with it.
- `scripts/install-bun.ps1` keeps installing an exact version from npm with a sha512 check into a folder of its own (`%LOCALAPPDATA%\bun-pinned`), instead of Bun's official `install.ps1`, which installs into and overwrites `~\.bun\bin`.
- Moving the pin means editing `packageManager` and `PINNED_REVISION` together, where `PINNED_REVISION` is the `Bun.revision` the installed Windows binary reports, not the npm package's `gitHead`.
