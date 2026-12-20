// scripts/check-bun.ts
//
// Usage: bun scripts/check-bun.ts   (runs first in `bun run typecheck`)
//
// Fails unless the running Bun is the stable Bun pinned in package.json's
// "packageManager". Nothing in Bun enforces that field, so this check is the
// only enforcement. Moving the pin means editing "packageManager" and
// PINNED_REVISION together, then rerunning scripts/install-bun.ps1.

import pkg from "../package.json" with { type: "json" };

// Bun.revision of the npm build named in packageManager (the binary reports
// its own build commit, not the npm package's gitHead).
const PINNED_REVISION = "9749a871ac9f4fec0bc51eea60116890314e5e37";

if (Bun.revision !== PINNED_REVISION) {
  console.error(
    [
      `Wrong Bun: running ${Bun.version} (${Bun.revision}).`,
      `This repo is pinned to ${pkg.packageManager} (revision ${PINNED_REVISION}).`,
      "Install it with: powershell -ExecutionPolicy Bypass -File .\\scripts\\install-bun.ps1",
    ].join("\n")
  );
  process.exit(1);
}
