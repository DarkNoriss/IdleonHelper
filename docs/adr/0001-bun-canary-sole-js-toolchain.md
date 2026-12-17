# Bun canary is the only JS toolchain

We develop, test, lint, format and build with a pinned Bun canary and no Node or pnpm on the dev machine: `bun install`, `bun test` (Vitest dropped), `bun lint` and `bun fmt` (oxlint/oxfmt-compatible, replacing Biome/Ultracite), and Bun running the electron-vite and electron-builder steps. One fast tool replaces four, and Bun's built-in linter and formatter make a separate lint stack unnecessary. We take the canary channel on purpose, pinned to one build, to get those built-ins; the cost is tracking a pre-release and moving the pin deliberately.

## Consequences

- The shipped app still runs on Electron's embedded Node; this decision covers the dev toolchain only.
- Lint and format config are `.oxlintrc.json` and `.oxfmtrc.json`, so the oxc editor extension and plain oxlint/oxfmt stay usable as fallbacks.
- No `package.json` script may be named `fmt`, since it would shadow `bun fmt`.
