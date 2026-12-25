// scripts/build-worker.ts
//
// Usage: runs as electrobun.config.ts `scripts.preBuild`, with Electrobun's Bun.
//
// Electrobun bundles one Bun entrypoint, and Bun does not follow
// `new Worker(path)`, so the workers (the planning of Alchemy, Construction,
// the Sushi Station, Research and Minehead, the Local save's reader, the Due
// list) are bundled here into out/workers/. build.copy ships them to Resources/app/workers/,
// where their orchestrators load them from.

import path from "node:path";

const root = path.join(import.meta.dirname, "..");

const result = await Bun.build({
  entrypoints: [
    path.join(root, "src/bun/workers/alchemy-planning.worker.ts"),
    path.join(root, "src/bun/workers/construction-planning.worker.ts"),
    path.join(root, "src/bun/workers/sushi-planning.worker.ts"),
    path.join(root, "src/bun/workers/research-planning.worker.ts"),
    path.join(root, "src/bun/workers/minehead-planning.worker.ts"),
    path.join(root, "src/bun/workers/local-save.worker.ts"),
    path.join(root, "src/bun/workers/due-list.worker.ts"),
  ],
  outdir: path.join(root, "out/workers"),
  target: "bun",
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  throw new Error("Failed to bundle the workers");
}
