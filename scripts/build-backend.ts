// scripts/build-backend.ts
//
// Usage: bun run build:backend
//
// Publishes the .NET backend (self-contained, win-x64) into resources/backend,
// where electrobun.config.ts copies it from. Needs the .NET SDK on PATH.

import { cp, rm } from "node:fs/promises";
import path from "node:path";
import { $ } from "bun";

const root = path.join(import.meta.dirname, "..");
const publishDir = path.join(root, "backend/publish");
const outDir = path.join(root, "resources/backend");

await rm(outDir, { recursive: true, force: true });

await $`dotnet publish ./backend/IdleonHelperBackend.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=false -p:DebugType=None -o ${publishDir}`.cwd(
  root
);

await cp(publishDir, outDir, { recursive: true });
await rm(publishDir, { recursive: true, force: true });

console.log("Backend build complete: resources/backend/");
