# electron-app

An Electron application with React and TypeScript

## Project Setup

### Install

```bash
$ pnpm install
```

### Development

```bash
$ pnpm dev
```

### Check and test

Run both before opening a PR (CI runs `pnpm check`):

```bash
# Lint, format check (Biome via ultracite) and typecheck
$ pnpm check

# Unit tests (Vitest)
$ pnpm test
```

### Build

```bash
# Build backend only
$ pnpm build:backend

# Build application
$ pnpm build
```
