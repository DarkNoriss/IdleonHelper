// Why not one of the day's Particle upgrades can be used, worked out off the
// page's thread (ADR 0014): the rules are the planner's, which weigh every
// Bubble.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import { DEFAULT_BUBBLE_WISHES } from "@/shared/alchemy/bubble-order";
import {
  type ParticleStock,
  type ParticlesBlockedBy,
  particlesBlockedBy,
} from "@/shared/alchemy/particle-upgrades";

export type BlockedReader = OffThread<ParticleStock, ParticlesBlockedBy | null>;

/** By the Bubble goals every account starts with: the player cannot change
 *  them yet. */
export const readBlocked = (stock: ParticleStock): ParticlesBlockedBy | null =>
  particlesBlockedBy(stock, DEFAULT_BUBBLE_WISHES);

export const createBlockedReader = (): BlockedReader =>
  createOffThread<ParticleStock, ParticlesBlockedBy | null>({
    startWorker: () =>
      new Worker(new URL("./particles-blocked-worker.ts", import.meta.url), {
        type: "module",
      }),
    runInPlace: readBlocked,
  });

let shared: BlockedReader | null = null;

/** The dashboard's one reader, started on first use. */
export const dashboardBlockedReader = (): BlockedReader =>
  (shared ??= createBlockedReader());
