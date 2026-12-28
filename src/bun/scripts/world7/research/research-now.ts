// Research as it is in the game now (#420): the newest Save, with all that
// this app did since and no Save shows yet. Every mode of the Research Script
// starts from it.

import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { owned, type ResearchAccount } from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import {
  ownedShapes,
  type Owners,
  withOwners,
} from "../../../../shared/research/shape-job";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { GridShape, Lens, ResearchData } from "../../../../types/research";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import type { AwayLog } from "../../_shared/away/away";
import type { BuyMemory } from "./buy-memory";
import type { LensMemory } from "./lens-memory";
import type { ResearchTripMemory } from "./memory";
import type { ShapeLayout, ShapeMemory } from "./shape-memory";

/** What the Runs left in the game, kept while the app runs. */
export type Memories = {
  trips: ResearchTripMemory;
  buys: BuyMemory;
  lenses: LensMemory;
  shapes: ShapeMemory;
};

export type Saved = {
  research: ResearchData;
  character: number;
  account: ResearchAccount;
  /** The game's clock, in seconds. */
  clock: number | null;
  lenses: Lens[];
  /** Where the owned Grid shapes lie. */
  shapes: GridShape[];
  whereabouts: Whereabouts;
};

/** What a Save holds, or why it is not enough. A few milliseconds' work: only
 *  Research and the whereabouts keys are parsed. */
export const savedOf = ({ save }: SaveSnapshot): Saved | string => {
  const research = parseResearch(save);
  if (research === null) {
    return "the Save holds no Research";
  }
  const saved = savedAccountOf(research);
  const whereabouts = parseWhereabouts(save);
  if (saved === null || whereabouts === null) {
    return "the Save does not say which character is active, or where";
  }
  return {
    ...saved,
    research,
    lenses: research.lenses,
    shapes: research.shapes.slice(0, ownedShapes(saved.account)),
    whereabouts,
  };
};

const lensesOwned = (account: ResearchAccount): number =>
  Object.values(owned(account).value.lenses).reduce((sum, n) => sum + n, 0);

type ResearchNowDeps = {
  save: RunSave;
  now: () => number;
  log: AwayLog;
  memories: Memories;
};

export type ResearchNow = ReturnType<typeof followResearch>;

/** Research from a Save on; `newer` takes the ones that follow. */
const followResearch = (
  { save, now, log, memories }: ResearchNowDeps,
  first: SaveSnapshot,
  start: Saved
) => {
  const { trips, buys, lenses, shapes } = memories;
  const { character } = start;
  trips.belongsTo(character);
  let builtAt = lenses.builtAt(first);
  let snapshot = first;
  let saved = start;

  /** Takes a Save when it is from after `from`: one built again from the same
   *  game data, or from the cache, shows nothing new (#446). */
  const take = (newer: SaveSnapshot, from: number): boolean => {
    const newerBuiltAt = lenses.builtAt(newer);
    if (newerBuiltAt <= from) {
      return false;
    }
    const read = savedOf(newer);
    if (typeof read === "string") {
      return false;
    }
    if (read.character !== character) {
      throw new Error("another character is active now");
    }
    builtAt = newerBuiltAt;
    snapshot = newer;
    saved = read;
    return true;
  };

  const lensesNow = (): { lenses: Lens[]; sure: boolean } =>
    lenses.lenses({ lenses: saved.lenses, builtAt });
  const layoutNow = (): ShapeLayout & { sure: boolean } =>
    shapes.layout(character, {
      shapes: saved.shapes,
      squares: saved.account.squares,
      builtAt,
    });
  const accountWith = (owners: Owners): ResearchAccount => {
    const found = new Set(trips.trip(now()).found);
    const { observations } = saved.account;
    const account = buys.withBought(character, saved.account, builtAt);
    return {
      ...account,
      lenses: lensesNow().lenses,
      squares: withOwners(account.squares, owners),
      observations: observations.some((one, o) => !one.found && found.has(o))
        ? observations.map((one, o) =>
            found.has(o) ? { ...one, found: true } : one
          )
        : observations,
    };
  };

  /** Whether the Save, and what this Run saw, say where everything is: not
   *  while an earlier Run sent input that the Save cannot show. */
  const isSure = (): boolean =>
    lensesNow().sure &&
    layoutNow().sure &&
    buys.isSure(character, builtAt) &&
    trips.isSure(builtAt);
  /** The first time a Save can show all that was done. */
  const shownFrom = (): number =>
    Math.max(
      lenses.shownFrom(),
      shapes.shownFrom(character),
      buys.shownFrom(character),
      trips.shownFrom()
    );
  /** Waits for a Save from after `after`; false when none came. */
  const newerSave = async (
    after: number,
    timeoutMs: number
  ): Promise<boolean> => {
    const deadline = now() + timeoutMs;
    const from = Math.max(after, builtAt);
    for (let since = from; now() < deadline;) {
      const newer = await save.waitForNewer(since, {
        timeoutMs: deadline - now(),
      });
      if (newer === null) {
        return false;
      }
      since = newer.receivedAt;
      if (take(newer, from)) {
        return true;
      }
    }
    return false;
  };

  return {
    character,
    /** The Save alone. */
    saved: () => saved,
    /** When the game data of that Save first came to the app; 0 for one from
     *  the cache, which shows nothing done since. */
    builtAt: () => builtAt,
    /** When that Save was built, also one from the cache. */
    savedAt: (): number => snapshot.lastUpdated ?? snapshot.receivedAt,
    lenses: lensesNow,
    layout: layoutNow,
    accountWith,
    account: () => accountWith(layoutNow().owners),
    /** Lenses the account has earned and the Save lacks: the game gives them
     *  their kind when the Research screen opens. */
    lensesWaiting: (): number =>
      Math.max(
        0,
        lensesOwned(accountWith(layoutNow().owners)) - saved.lenses.length
      ),
    isSure,
    shownFrom,
    newer: newerSave,
    /** Waits for a Save that shows what earlier Runs did, when the last one
     *  cannot; false when none came. */
    makeSure: async (): Promise<boolean> => {
      if (isSure()) {
        return true;
      }
      log(
        "info",
        "the last Save is older than what an earlier Run did: wait for a newer one, at most 5 minutes"
      );
      return newerSave(shownFrom(), CLOUD_WRITE_INTERVAL_MS);
    },
  };
};

/** Research as a new Run finds it, or why the Save does not tell. */
export const researchNow = (deps: ResearchNowDeps): ResearchNow | string => {
  const { trips, buys, lenses, shapes } = deps.memories;
  for (const memory of [trips, buys, lenses, shapes]) {
    memory.newRun();
  }
  const first = deps.save.latest();
  const start =
    first === null ? "no Save yet, sign in to sync one" : savedOf(first);
  return first === null || typeof start === "string"
    ? String(start)
    : followResearch(deps, first, start);
};
