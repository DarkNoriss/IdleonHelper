// The `collect` mode (#516): the day's Jewel Cogs first, then other Cogs from
// the best maker down, until only the Spare places kept free are left.
//
// A new Cog goes to the first empty Spare place. So a click counts when the
// screen shows a Cog on that place, whatever it looks like; its picture says
// whether it is a Jewel Cog. One that has been collected cannot be put back.
//
// A Jewel Cog takes no Ulti Cog but empties their maker. That costs none: on a
// grown account 11 wait again within a second, and only the last few of many
// take hours (docs/game-data/construction.md#jewel-cogs). So the Jewel Cogs,
// which lapse at the daily reset, come first.

import { SPARE_PAGE } from "../../../../shared/construction/cog-drags";
import { COG_MAKERS } from "../../../../shared/construction/makers";
import {
  makerName,
  placeText,
} from "../../../../shared/construction/place-words";
import { SPARE_FROM } from "../../../../shared/construction/rules";
import { sparePlacesKeptFree } from "../../../../shared/construction/spare-places";
import {
  JEWEL_COG_NEEDS_WAITING,
  jewelCogsLeft,
} from "../../../../shared/daily-allowance";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { CogMemory } from "./cog-memory";
import {
  collectPoint,
  readSpares,
  readWaiting,
  type SpareSeen,
} from "./construction-screen";
import {
  inConstruction,
  type ModeDeps,
  mustReadOnPage,
  openCogs,
  openSparePage,
  reachOrStop,
  readOnPage,
  savedConstruction,
} from "./way-in";

const pageOf = (spare: number): number => Math.floor(spare / SPARE_PAGE) + 1;

export type CollectDeps = ModeDeps & { memory: CogMemory };

const ULTI = COG_MAKERS.length - 1;
/** A Jewel Cog empties the Ulti maker. On a grown account enough wait for the
 *  next one in about a second (#465); on a young one it takes hours. */
const REFILLS_MS = 5000;
const SHOWS_MS = 1500;
const POLL_MS = 100;

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

export const runCollect = async (deps: CollectDeps): Promise<void> => {
  const saved = savedConstruction(deps);
  if (saved === null) {
    return;
  }
  const keptFree = sparePlacesKeptFree(saved.daily);
  if (keptFree === null) {
    deps.log(
      "warn",
      "nothing done: the Save does not say how many Small cogs come a day, so not how many Spare places to keep free"
    );
    return;
  }
  await inConstruction(deps, async (inside) => {
    await collect(inside, saved, keptFree);
  });
};

/** What was collected, filled in as it goes on. */
export type Collected = {
  jewel: number;
  /** Nooby, Decent, Superb, Ulti. */
  byMaker: number[];
  /** Jewel or Ulti Cogs that could not be told apart. */
  unknown: number;
};

export const noneCollected = (): Collected => ({
  jewel: 0,
  byMaker: COG_MAKERS.map(() => 0),
  unknown: 0,
});

/** The job, with Construction open.
 *  @returns how many Jewel Cogs are left today; null when that is not known. */
export const collect = async (
  deps: CollectDeps,
  saved: ConstructionSave,
  keptFree: number,
  taken: Collected = noneCollected(),
  /** Takes a Cog only while a Jewel Cog is known to be left. */
  jewelCogsOnly = false
): Promise<number | null> => {
  const { game, log, memory, now, save, wait } = deps;
  const snapshot = save.latest();
  if (snapshot !== null) {
    // What this Save shows is not remembered any longer.
    memory.now(saved, memory.builtAt(snapshot));
  }
  let left = memory.jewelCogsLeft({
    left: jewelCogsLeft(saved.daily),
    at: snapshot?.lastUpdated ?? snapshot?.receivedAt ?? null,
  });

  // ── Spare places ─────────────────────────────────────────────────────────

  /** The empty places among those the account surely has, in their order. */
  const emptySpares = async (): Promise<number[]> => {
    const has = saved.sparePlacesUsable.atLeast;
    const empty: number[] = [];
    for (let page = 1; (page - 1) * SPARE_PAGE < has; page++) {
      await openSparePage(deps, page);
      const seen = await mustReadOnPage(deps, page, () => readSpares(game));
      empty.push(
        ...seen.flatMap((one, i) => {
          const spare = (page - 1) * SPARE_PAGE + i;
          return one === "empty" && spare < has ? [spare] : [];
        })
      );
    }
    return empty;
  };

  // ── Collecting ───────────────────────────────────────────────────────────

  const waitingAt = async (
    maker: number,
    until: (waiting: number) => boolean = () => true,
    ms = SHOWS_MS
  ): Promise<number> => {
    for (const end = now() + ms; ;) {
      const isLast = now() >= end;
      const waiting = await readWaiting(game, maker);
      if (waiting !== null && (isLast || until(waiting))) {
        return waiting;
      }
      if (isLast) {
        throw new Error(
          `read how many Cogs wait at the ${makerName(maker)} maker: it does not read`
        );
      }
      await wait(POLL_MS);
    }
  };

  const knowLeft = (known: number | null): void => {
    left = known;
    memory.sawJewelCogs(known === null ? null : { left: known, seenAt: now() });
  };

  /** Takes one Cog, which goes to this place. When it cannot be told whether
   *  one came, the place is remembered too: what lies there is unknown. */
  const take = async (maker: number, spare: number): Promise<SpareSeen> => {
    const place = spare % SPARE_PAGE;
    const sparePage = pageOf(spare);
    let seen: SpareSeen = "empty";
    let before: SpareSeen[] | null = null;
    await reachOrStop(deps, `collect from the ${makerName(maker)} maker`, {
      read: async () => {
        // Also the read of the page right before each click.
        const page = await readOnPage(deps, sparePage, () => readSpares(game));
        if (page === null) {
          return null;
        }
        seen = page[place]!;
        if (seen === "empty") {
          before = page;
        }
        // A Cog of a picture that is not known, unless other places changed
        // too: then something lies over them.
        const isAlone = before?.every(
          (was, i) => i === place || was === page[i]
        );
        return seen === "other" && !isAlone ? null : seen;
      },
      isThere: (state) => state !== "empty",
      click: collectPoint(maker),
    }).finally(() => memory.collected(saved, spare, now()));
    return seen;
  };

  /** Counts it, and learns from it how many Jewel Cogs are left. */
  const took = (
    maker: number,
    spare: number,
    cog: SpareSeen,
    couldBeJewel: boolean
  ): void => {
    if (cog === "small") {
      // The game put it there, and the Cog of the click elsewhere, if any.
      if (couldBeJewel) {
        knowLeft(null);
      }
      return;
    }
    if (cog === "jewel") {
      taken.jewel++;
      // One more than there should have been: how many a day is not known.
      knowLeft(left === null || left === 0 ? null : left - 1);
      return;
    }
    if (cog === "other") {
      log(
        "warn",
        `the picture of the Cog on ${placeText(SPARE_FROM + spare)} is not known`
      );
      if (couldBeJewel) {
        taken.unknown++;
        knowLeft(null);
        return;
      }
    }
    taken.byMaker[maker]!++;
    if (couldBeJewel) {
      // The game gives an Ulti Cog there only when no Jewel Cog is left.
      knowLeft(0);
    }
  };

  const doneText = (): string =>
    [
      taken.jewel > 0 && count(taken.jewel, "Jewel Cog"),
      ...taken.byMaker.map(
        (n, maker) => n > 0 && count(n, `${makerName(maker)} Cog`)
      ),
      taken.unknown > 0 && `${count(taken.unknown, "Cog")} of a kind not known`,
    ]
      .filter((part) => part !== false)
      .join(", ");

  // ── The job ──────────────────────────────────────────────────────────────

  await openCogs(deps, "open");
  const empty = await emptySpares();
  const roomAtStart = empty.length - keptFree;
  let room = roomAtStart;
  let isRefilling = false;
  const lastMaker = jewelCogsOnly ? ULTI : 0;
  const isDone = (): boolean =>
    room <= 0 || (jewelCogsOnly && (left ?? 0) <= 0);
  try {
    for (let maker = ULTI; maker >= lastMaker; maker--) {
      while (!isDone()) {
        const waiting: number = isRefilling
          ? await waitingAt(
              maker,
              (n) => n >= JEWEL_COG_NEEDS_WAITING,
              REFILLS_MS
            )
          : await waitingAt(maker);
        isRefilling = false;
        if (
          waiting === 0 ||
          (jewelCogsOnly && waiting < JEWEL_COG_NEEDS_WAITING)
        ) {
          break;
        }
        const spare = empty.shift()!;
        await openSparePage(deps, pageOf(spare));
        const couldBeJewel: boolean =
          maker === ULTI && waiting >= JEWEL_COG_NEEDS_WAITING;
        let cog: SpareSeen;
        try {
          cog = await take(maker, spare);
        } catch (error) {
          if (couldBeJewel) {
            knowLeft(null);
          }
          throw error;
        }
        took(maker, spare, cog, couldBeJewel);
        isRefilling = cog === "jewel" || (cog === "other" && couldBeJewel);
        room--;
      }
    }
  } finally {
    const said = doneText();
    if (said !== "") {
      log("info", `collected ${said}`);
    }
  }
  if (roomAtStart <= 0) {
    log(
      "info",
      `no room: ${count(empty.length, "Spare place")} free, and ${keptFree} stay free for Small cogs and to move Cogs around in`
    );
  } else if (jewelCogsOnly) {
    log(
      "info",
      left === 0
        ? "no Jewel Cog is left today"
        : "no more Jewel Cog can be taken now"
    );
  } else if (room === roomAtStart) {
    log("info", "nothing to do: no Cog waits at any maker");
  } else {
    log(
      "info",
      room > 0
        ? `no Cog waits any more: ${count(empty.length, "Spare place")} free`
        : `stopped at the ${count(empty.length, "Spare place")} that stay free`
    );
  }
  return left;
};
