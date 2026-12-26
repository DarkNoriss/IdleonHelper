// One Alchemy Cycle as it is kept (#709): when and why it came, how each part
// ended, what rose and what was spent. No character is named in it.
import type { RunSummary } from "../sessions";
import type { AlchemyPart, CycleCause } from "./due";

/** Something that has a higher level now. */
export type Rise = {
  name: string;
  from: number;
  to: number;
  /** Its `flatIndex`, when it is a Bubble. */
  bubble?: number;
};

/** What a Cycle took, at the most: the game shows it too roughly to count. */
export type Spending = {
  particles: number;
  /** Of the four liquids. */
  liquids: number[];
  /** By the game's own item name. */
  materials: Record<string, number>;
  coins: number;
  fragments: number;
};

export const nothingSpent = (): Spending => ({
  particles: 0,
  liquids: [0, 0, 0, 0],
  materials: {},
  coins: 0,
  fragments: 0,
});

/** How a part of the work ended, and why it did no more. */
export type PartEnd = {
  part: AlchemyPart;
  kind: "done" | "nothingDue" | "failed";
  why: string;
  rose: Rise[];
};

export type AlchemyCycleSummary = RunSummary & {
  ended: "done" | "failed" | "frozen" | "stopped";
  /** What went wrong; null when nothing did. */
  why: string | null;
  /** Why it came. */
  cause: CycleCause;
  /** Those that had their turn. */
  parts: PartEnd[];
  spent: Spending;
  /** Particle upgrades left at the start and at the end; null when not
   *  known. */
  particleUpgrades: { before: number | null; left: number | null };
  /** The daily reset that ends its Game day, by the game's clock in ms. */
  day: number | null;
};

/** How many the page lists. */
export const CYCLES_SHOWN = 30;

/** The Alchemy Cycles of one Alchemy session, newest first. */
export type AlchemySession = {
  sessionId: string;
  cycles: AlchemyCycleSummary[];
};

/** The last Alchemy Cycles by session, each once, both newest first. */
export const newestSessions = (
  sessions: readonly AlchemySession[]
): AlchemySession[] => {
  const all = new Map<
    number,
    { sessionId: string; cycle: AlchemyCycleSummary }
  >();
  for (const { sessionId, cycles } of sessions) {
    for (const cycle of cycles) {
      all.set(cycle.start, { sessionId, cycle });
    }
  }
  const byId = new Map<string, AlchemyCycleSummary[]>();
  for (const { sessionId, cycle } of [...all.values()]
    .sort((a, b) => b.cycle.start - a.cycle.start)
    .slice(0, CYCLES_SHOWN)) {
    byId.set(sessionId, [...(byId.get(sessionId) ?? []), cycle]);
  }
  return [...byId].map(([sessionId, cycles]) => ({ sessionId, cycles }));
};
