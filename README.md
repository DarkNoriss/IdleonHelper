# electron-app

An Electron application with React and TypeScript

## Project Setup

The JS toolchain is a pinned Bun canary, and nothing else: no Node or pnpm is
needed. The pinned version is `packageManager` in `package.json` (see
`docs/adr/0001-bun-canary-sole-js-toolchain.md`).

### Install Bun

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-bun.ps1
```

The script downloads exactly the pinned build, checks its sha512 against the
npm registry and puts `bun.exe` in `%LOCALAPPDATA%\bun-canary`. Add that folder
to your `PATH` ahead of any other Bun. `bun run typecheck` fails at once, naming
the pinned version, if a different Bun is running.

### Install

```bash
$ bun install
```

### Development

```bash
$ bun dev
```

### Check and test

Run both before opening a PR:

```bash
# Typecheck (pin check, then bun check)
$ bun run typecheck

# Unit tests (bun test; bun run test:watch to watch)
$ bun test
```

### Build

```bash
# Build backend only
$ bun run build:backend

# Build application (typecheck, then electron-vite build)
$ bun run build

# Package the Windows installer into dist/
$ bun x electron-builder --win
```
