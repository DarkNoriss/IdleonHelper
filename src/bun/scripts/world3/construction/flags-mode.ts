// The `flags` mode (#515): opens the Cog tab, where the game opens the Cog slot
// of every full Flag, and stands the Flags on the cheapest locked Cog slots.
//
// The screen is the truth, a Save can be minutes old: which Cog slots are
// locked and where the Flags stand is read from it before every move. The Save
// says which places to look at, and how full they are.

import {
  FLAGS,
  flagSlots,
  lockedCogSlots,
} from "../../../../shared/construction/cog-slots";
import { placeText } from "../../../../shared/construction/place-words";
import { BOARD_PLACES } from "../../../../shared/construction/rules";
import type {
  CogSlot,
  ConstructionSave,
} from "../../../../types/construction-save";
import {
  type CogSlotState,
  cogSlotPoint,
  NEUTRAL,
  PLACE_FLAGS,
  readCogSlots,
  readFlagBox,
  readFlagsPlaced,
  readSwitch,
} from "./construction-screen";
import {
  inConstruction,
  type ModeDeps,
  openCogs,
  openTab,
  reachOrStop,
  savedConstruction,
} from "./way-in";

/** With the Cog tab open the game looks for full Flags within this time. */
const OPENS_MS = 2500;
/** A Flag is moved in two steps, and a Cog slot may open meanwhile. */
const MAX_STEPS = 4 * FLAGS;

const count = (n: number): string => `${n} Flag${n === 1 ? "" : "s"}`;

/** The Cog slots a Flag may stand on by the Save, also those of which it does
 *  not say whether they are open. */
const slotsToWatch = (save: ConstructionSave): CogSlot[] =>
  [...save.board, ...save.sideColumns].filter(
    ({ slot, open }) =>
      open !== true && (slot < BOARD_PLACES || save.sideColumnsOpen === true)
  );

/** Why no Flag has anything to do. */
const nothingLocked = (save: ConstructionSave): string => {
  if (lockedCogSlots(save).length === 0) {
    return "every Cog slot is open";
  }
  return save.sideColumnsOpen === false
    ? "every Cog slot of the Cog board is open, and the Side columns are locked"
    : "every Cog slot of the Cog board is open, and the Save does not say whether the Side columns are unlocked";
};

type Seen = {
  /** Of the watched Cog slots, in their order. */
  states: (CogSlotState | null)[];
  placed: number;
};

export const runFlags = async (deps: ModeDeps): Promise<void> => {
  const saved = savedConstruction(deps);
  if (saved === null) {
    return;
  }
  if (slotsToWatch(saved).length === 0) {
    deps.log("info", `nothing to do: ${nothingLocked(saved)}`);
    return;
  }
  await inConstruction(deps, (inside) => placeFlags(inside, saved));
};

/** What the job did, filled in as it goes on. */
export type FlagsDone = {
  /** Flags taken off and placed. */
  moves: number;
  /** Places whose Cog slot opened since the Save. */
  opened: number[];
  /** The Save with what the screen said and the job did. */
  save: ConstructionSave;
};

export const noFlagMoved = (save: ConstructionSave): FlagsDone => ({
  moves: 0,
  opened: [],
  save,
});

/** The job, with Construction open. */
export const placeFlags = async (
  deps: ModeDeps,
  saved: ConstructionSave,
  done: FlagsDone = noFlagMoved(saved)
): Promise<void> => {
  const { game, log, wait } = deps;
  /** The Save, with what the screen says put into it. */
  const account = structuredClone(saved);
  done.save = account;
  const watched = slotsToWatch(account);
  const slots = watched.map(({ slot }) => slot);
  const nameOf = (slot: number): string =>
    placeText(watched.find((one) => one.slot === slot)!.place);
  const names = (list: readonly number[]): string =>
    list.map(nameOf).join("; ");

  const switchFlags = (to: "on" | "off"): Promise<void> =>
    reachOrStop(deps, `switch Place Flags ${to}`, {
      read: () => readSwitch(game, "placeFlags"),
      isThere: (state) => state === to,
      click: PLACE_FLAGS,
    });

  const closeBox = (): Promise<void> =>
    reachOrStop(deps, "let go of the selected Flag", {
      read: () => readFlagBox(game, slots),
      isThere: (box) => box === "none",
      click: NEUTRAL,
    });

  // ── What the screen shows ────────────────────────────────────────────────

  /** Why the read cannot be worked with; null when it can. */
  const problemOf = ({
    states,
    placed,
  }: {
    states: Seen["states"];
    placed: number | null;
  }): string | null => {
    if (placed === null) {
      return 'read the Flags: the line "Flags Placed" does not read';
    }
    const seen = states.filter((state) => state === "flag").length;
    const unread = slots.filter((_, i) => states[i] === null);
    const notRead =
      unread.length === 0 ? "" : `; does not read: ${names(unread)}`;
    if (seen !== placed) {
      return `read the Flags: ${count(placed)} are placed, but ${seen} read on the Cog slots${notRead}`;
    }
    const wanted = flagSlots(withScreen(states)).filter((slot) =>
      unread.includes(slot)
    );
    return wanted.length === 0
      ? null
      : `read the Cog slots: ${names(wanted)} does not read, and a Flag belongs there`;
  };

  const withScreen = (states: Seen["states"]): ConstructionSave => {
    for (const [i, one] of watched.entries()) {
      one.open = states[i] === "open";
      one.filled = one.open ? null : (one.filled ?? 0);
    }
    const flags = slots.filter((_, i) => states[i] === "flag");
    account.flags = Array.from({ length: FLAGS }, (_, i) => flags[i] ?? "none");
    return account;
  };

  const look = async () => {
    const states = await readCogSlots(game, slots);
    return { states, placed: await readFlagsPlaced(game) };
  };

  /** Where the Flags stand now. What lies over a place goes when the tab is
   *  opened anew: once, then it ends the job. */
  const see = async (): Promise<Seen> => {
    let seen = await look();
    let problem = problemOf(seen);
    if (problem !== null) {
      log("info", `${problem}. Open the Cogs tab anew`);
      await openTab(deps, "buildings");
      await openCogs(deps);
      await wait(OPENS_MS);
      seen = await look();
      problem = problemOf(seen);
    }
    if (problem !== null) {
      throw new Error(problem);
    }
    withScreen(seen.states);
    return seen as Seen;
  };

  // ── The steps ────────────────────────────────────────────────────────────

  const readSlot = async (slot: number): Promise<CogSlotState | null> =>
    (await readCogSlots(game, [slot]))[0]!;

  /** The first click on a Flag selects it, the second one takes it off. */
  const lift = async (slot: number): Promise<void> => {
    await switchFlags("on");
    await closeBox();
    const step = `take the Flag off ${nameOf(slot)}`;
    await reachOrStop(deps, `${step}: select it`, {
      read: () => readFlagBox(game, slots),
      isThere: (box) => box === slot,
      from: "none",
      click: cogSlotPoint(slot),
    });
    await reachOrStop(deps, step, {
      read: () => readSlot(slot),
      isThere: (state) => state === "locked",
      from: "flag",
      click: cogSlotPoint(slot),
    });
    await closeBox();
    log("info", `Flag taken off ${nameOf(slot)}`);
  };

  const place = async (slot: number): Promise<void> => {
    await switchFlags("on");
    await closeBox();
    await reachOrStop(deps, `place a Flag on ${nameOf(slot)}`, {
      read: () => readSlot(slot),
      isThere: (state) => state === "flag",
      from: "locked",
      click: cogSlotPoint(slot),
    });
    // The box covers the places above, which may be read next.
    await closeBox();
    log("info", `Flag placed on ${nameOf(slot)}`);
  };

  // ── The job ──────────────────────────────────────────────────────────────

  await openCogs(deps);
  await wait(OPENS_MS);
  for (let steps = 0; ; steps++) {
    const { states, placed } = await see();
    if (steps === 0) {
      const opened = slots.filter((_, i) => states[i] === "open");
      if (opened.length > 0) {
        log("info", `open now: ${names(opened)}`);
        done.opened = watched
          .filter(({ slot }) => opened.includes(slot))
          .map(({ place: at }) => at);
      }
    }
    const planned = flagSlots(account);
    const isStanding = (slot: number): boolean => account.flags.includes(slot);
    const missing = planned.find((slot) => !isStanding(slot));
    if (missing === undefined) {
      if (done.moves === 0) {
        log(
          "info",
          `nothing to do: ${planned.length === 0 ? nothingLocked(account) : "every Flag stands on a planned Cog slot"}`
        );
      }
      break;
    }
    if (steps === MAX_STEPS) {
      throw new Error(`place the Flags: not done after ${MAX_STEPS} steps`);
    }
    const extra = slots.find(
      (slot) => isStanding(slot) && !planned.includes(slot)
    );
    if (placed < FLAGS) {
      await place(missing);
    } else if (extra === undefined) {
      throw new Error("place the Flags: none is free, and none is to move");
    } else {
      await lift(extra);
    }
    done.moves++;
  }
  await switchFlags("off");
};
