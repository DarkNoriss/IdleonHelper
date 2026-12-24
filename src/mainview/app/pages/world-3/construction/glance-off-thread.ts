// The Construction page's glance at the Save, worked out off the page's thread
// (ADR 0014), as on the Research page: it parses the whole Save. The worker
// gets the Save's text, which is cheaper to hand over than the parsed Save.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import { type ConstructionGlance, type GlanceJob, readGlance } from "./glance";

export type GlanceReader = OffThread<GlanceJob, ConstructionGlance | null>;

export const createGlanceReader = (): GlanceReader =>
  createOffThread<GlanceJob, ConstructionGlance | null>({
    startWorker: () =>
      new Worker(new URL("./glance-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: ({ rawJson, trimmedSeen }) => readGlance(rawJson, trimmedSeen),
  });

let shared: GlanceReader | null = null;

/** The page's one reader, started on first use. */
export const pageGlanceReader = (): GlanceReader =>
  (shared ??= createGlanceReader());
