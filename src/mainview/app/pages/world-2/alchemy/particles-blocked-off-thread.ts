// Why not one of the day's Particle upgrades can be used, worked out off the
// page's thread (ADR 0014): the rules are the planner's, which weigh every
// Bubble.
import { createOffThread, type OffThread } from "@/lib/off-thread";
import type { BubbleWishes } from "@/shared/alchemy/bubble-order";
import {
  type ParticleStock,
  type ParticlesBlockedBy,
  particlesBlockedBy,
} from "@/shared/alchemy/particle-upgrades";

export type BlockedJob = {
  readonly stock: ParticleStock;
  /** The goals and skips of the Alchemy page. */
  readonly wishes: BubbleWishes;
};

export type BlockedReader = OffThread<BlockedJob, ParticlesBlockedBy | null>;

export const readBlocked = ({
  stock,
  wishes,
}: BlockedJob): ParticlesBlockedBy | null => particlesBlockedBy(stock, wishes);

export const createBlockedReader = (): BlockedReader =>
  createOffThread<BlockedJob, ParticlesBlockedBy | null>({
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
