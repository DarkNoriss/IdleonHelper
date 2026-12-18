// scripts/build-worker.ts
//
// Usage: runs as electrobun.config.ts `scripts.preBuild`, with Electrobun's Bun.
//
// Electrobun bundles one Bun entrypoint, and Bun does not follow
// `new Worker(path)`, so the construction solver worker is bundled here into
// out/workers/. build.copy ships it to Resources/app/workers/, where the
// orchestrator loads it from.

import path from "node:path";

const root = path.join(import.meta.dirname, "..");

const result = await Bun.build({
  entrypoints: [
    path.join(root, "src/bun/workers/construction-solver.worker.ts"),
  ],
  outdir: path.join(root, "out/workers"),
  target: "bun",
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  throw new Error("Failed to bundle the construction solver worker");
}
