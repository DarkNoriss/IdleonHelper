# Bun canary is the only JS toolchain

Status: superseded by ADR 0017 (the canary channel only; Bun as the sole JS toolchain stands).

We develop, test, lint, format and build with a pinned Bun canary and no Node or pnpm on the dev machine: `bun install`, `bun test` (Vitest dropped), `bun lint` and `bun fmt` (oxlint/oxfmt-compatible, replacing Biome/Ultracite), and Bun running the Vite and Electrobun build steps. One fast tool replaces four, and Bun's built-in linter and formatter make a separate lint stack unnecessary. We take the canary channel on purpose, pinned to one build, to get those built-ins; the cost is tracking a pre-release and moving the pin deliberately.

## Consequences

- This decision covers the dev toolchain only. Since ADR 0002 the shipped app runs on Electrobun's own Bun (1.4.4 at `electrobun` 2.0.8), and Electrobun's CLI bundles `src/bun` with that same Bun. Electrobun rejects a runtime override, so there are two Bun versions: our canary for install, Vite, tests, lint, format and the typecheck, and Electrobun's for the packaged app. The runtime Bun moves only when the `electrobun` pin moves.
- `bun-types` is pinned exactly to the runtime Bun, not to the canary, so the typecheck rejects Bun APIs newer than the runtime anywhere in the code. Moving the `electrobun` pin means moving `bun-types` with it. Behaviour differences the types cannot see are left to the smoke run of the built app.
- Lint and format config are `.oxlintrc.json` and `.oxfmtrc.json`, so the oxc editor extension and plain oxlint/oxfmt stay usable as fallbacks.
- No `package.json` script may be named `fmt`, since it would shadow `bun fmt`.
