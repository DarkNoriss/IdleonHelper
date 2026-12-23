// scripts/ensure-backend.ts
//
// Usage: bun scripts/ensure-backend.ts   (runs first in dev, start, build and package)
//
// Publishes the .NET backend when resources/backend is missing or older than
// the backend's sources, and does nothing otherwise. Without it a fresh
// checkout fails the bundle's copy step, and a checkout whose C# changed runs
// a backend that speaks an older protocol than the scripts.

import { stat } from "node:fs/promises";
import path from "node:path";
import { $, Glob } from "bun";

const root = path.join(import.meta.dirname, "..");
const backendDir = path.join(root, "backend");
const builtExe = path.join(root, "resources/backend/IdleonHelperBackend.exe");

const builtAt = await stat(builtExe).then(
  (s) => s.mtimeMs,
  () => undefined
);

const staleReason = async (): Promise<string | undefined> => {
  if (builtAt === undefined) {
    return "resources/backend is missing";
  }
  const sources = new Glob("**/*.{cs,csproj,manifest}");
  for await (const file of sources.scan({ cwd: backendDir })) {
    if (/^(bin|obj|publish)[\\/]/.test(file)) {
      continue;
    }
    const { mtimeMs } = await stat(path.join(backendDir, file));
    if (mtimeMs > builtAt) {
      return `backend/${file.replaceAll("\\", "/")} is newer than the built backend`;
    }
  }
  return undefined;
};

const reason = await staleReason();
if (reason !== undefined) {
  console.log(`Building the backend: ${reason}.`);
  await $`bun scripts/build-backend.ts`.cwd(root);
}
