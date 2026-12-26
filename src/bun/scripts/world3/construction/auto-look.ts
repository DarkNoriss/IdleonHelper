// What Construction Auto has worked out for it, as plain data for its worker:
// what a Save says is due with the plan for it, the drags to a plan's board,
// and how the account stands after a Construction Cycle.

import {
  trimmedSlots,
  trimmedSlotsSeen,
  trimmedSpeed,
} from "../../../../shared/construction/buildings";
import { orderDrags } from "../../../../shared/construction/cog-drags";
import {
  lockedCogSlots,
  openingHours,
  standingFlags,
} from "../../../../shared/construction/cog-slots";
import type { Fills } from "../../../../shared/construction/cycle-summary";
import {
  type ConstructionSwitches,
  type DueSave,
  dueSave,
} from "../../../../shared/construction/due";
import type { CogBoardGoal } from "../../../../shared/construction/goal";
import {
  type KeptBoard,
  layoutOfKept,
} from "../../../../shared/construction/kept-board";
import { type CogPlan, planCogs } from "../../../../shared/construction/plan";
import {
  type ConstructionCogs,
  constructionCogs,
  EMPTY,
  layCogs,
  type Rates,
} from "../../../../shared/construction/rules";
import { freeSparePlaces } from "../../../../shared/construction/spare-places";
import { boardTotals } from "../../../../shared/construction/totals";
import { trashable } from "../../../../shared/construction/trash-list";
import { errorMessage } from "../../../../shared/error-message";
import type { ConstructionSave } from "../../../../types/construction-save";

type AsOf = {
  /** The Cogs where some Save had them; `layout` says where they lie. */
  save: ConstructionSave;
  /** Null when only a later Save can tell. */
  layout: readonly number[] | null;
  /** When the app got what the Save says. */
  receivedAt: number;
  /** As counted on the screen; null before that. */
  trimmedSlots: number | null;
  untouched: KeptBoard | null;
};

export type LookRequest = AsOf & {
  ask: "look";
  goal: CogBoardGoal;
  switches: ConstructionSwitches;
  /** For the Flags that are full by then: their Cog slots open when the Cogs
   *  tab does, so the plan counts on them. Null for no guess. */
  now: number | null;
  /** Of each search; the planner's own number when left out. */
  steps?: number;
};

export type LookPlan = Pick<
  CogPlan,
  "drags" | "gain" | "layout" | "measured" | "planned" | "used" | "weights"
> & {
  hours: Map<number, number>;
  /** Places of the Surplus Cogs that the plan does not use. */
  trashable: number[];
  /** The Cog slots it counts on that the Save has locked. */
  opens: number[];
  staying: number;
};

export type Look = {
  due: DueSave;
  /** Null without a layout, or a reason why there is none. */
  plan: LookPlan | { failed: string } | null;
  rates: { now: Rates; untouched: Rates } | null;
  /** Null without a layout. */
  fills: Fills | null;
  /** What the Save lacks to check the totals by; null when nothing. */
  totalsUnknown: string | null;
};

/** The drags from where the Cogs lie to a plan's board, without the Cogs that
 *  are gone since. */
export type OrderRequest = {
  ask: "order";
  save: ConstructionSave;
  layout: readonly number[];
  target: readonly number[];
};
export type Order = Pick<CogPlan, "drags">;

export type AfterRequest = AsOf & { ask: "after" };
export type After = Pick<Look, "due" | "rates" | "fills">;

const HOUR_MS = 60 * 60_000;

export const accountOf = ({ save, layout }: Pick<AsOf, "save" | "layout">) => {
  const account = constructionCogs(save);
  return layout === null ? account : { ...account, layout };
};

const dueOf = (
  { save, layout, receivedAt, trimmedSlots }: AsOf,
  account: ConstructionCogs
): DueSave => {
  const due = dueSave(save, receivedAt, {
    account,
    trimmedSlots: trimmedSlotsSeen(save, trimmedSlots),
  });
  if (layout === null) {
    return due;
  }
  const free = freeSparePlaces({
    ...save,
    sparePlaces: save.sparePlaces.map((spare) => {
      const id = layout[spare.place]!;
      // Which Cog it is does not matter here, only that one is there.
      return id === EMPTY
        ? { ...spare, cog: "empty" as const }
        : spare.cog === "empty"
          ? { ...spare, cog: TAKEN }
          : spare;
    }),
  });
  return { ...due, collect: { ...due.collect, free } };
};
const TAKEN = {
  name: "",
  kind: "unknown",
  numbers: null,
  alreadyBoosted: false,
} as const;

const ratesOf = (
  { save, layout, untouched }: AsOf,
  account: ConstructionCogs
): Look["rates"] => {
  if (layout === null) {
    return null;
  }
  const now = layCogs(account).rates();
  return {
    now,
    untouched:
      untouched === null
        ? now
        : layCogs(
            account,
            layoutOfKept(save, layout, untouched).layout
          ).rates(),
  };
};

const fillsOf = (
  { save, layout, trimmedSlots: kept }: AsOf,
  account: ConstructionCogs
): Fills | null => {
  if (layout === null) {
    return null;
  }
  const board = layCogs(account);
  const { buildRate } = board.rates();
  const seen = trimmedSlotsSeen(save, kept);
  const proven = trimmedSlots(save);
  const speed = trimmedSpeed(save);
  const perHour = (slot: number): number | null =>
    slot < (seen ?? proven.atLeast)
      ? speed && speed * buildRate
      : seen !== undefined || proven.exact
        ? buildRate
        : null;
  return {
    flags: standingFlags(save).map((slot) => ({
      slot,
      perHour: board.flagRate(slot),
    })),
    buildings: save.buildSlots.flatMap((building, slot) =>
      typeof building === "number"
        ? [
            {
              building,
              level: save.buildings[building]?.level ?? null,
              perHour: perHour(slot),
            },
          ]
        : []
    ),
  };
};

/** The Cog slots whose Flag is full by then. */
const opensBy = (
  save: ConstructionSave,
  account: ConstructionCogs,
  hours: number
): number[] => {
  const { flagRate } = layCogs(account);
  const flagged = new Set(save.flags);
  return lockedCogSlots(save)
    .filter(
      ({ slot, filled, price }) =>
        flagged.has(slot) && filled + flagRate(slot) * hours >= price
    )
    .map(({ slot }) => slot);
};

const withOpen = (
  save: ConstructionSave,
  slots: readonly number[]
): ConstructionSave => {
  const opened = <T extends ConstructionSave["board"][number]>(one: T): T =>
    slots.includes(one.slot) ? { ...one, open: true, filled: null } : one;
  return {
    ...save,
    board: save.board.map(opened),
    sideColumns: save.sideColumns.map(opened),
    flags: save.flags.map((flag) =>
      typeof flag === "number" && slots.includes(flag) ? "none" : flag
    ),
  };
};

export const lookJob = (request: LookRequest): Look => {
  const { save, layout, goal, switches, now, receivedAt, steps } = request;
  const account = accountOf(request);
  const look: Look = {
    due: dueOf(request, account),
    plan: null,
    rates: ratesOf(request, account),
    fills: fillsOf(request, account),
    totalsUnknown: null,
  };
  if (layout === null) {
    return look;
  }
  const totals = boardTotals(save, account, layout);
  const opens =
    now === null || !switches.flags
      ? []
      : opensBy(save, account, Math.max(0, now - receivedAt) / HOUR_MS);
  const then = withOpen(save, opens);
  try {
    const plan = planCogs(then, goal, {
      account,
      layout,
      steps,
      flagsStay: !switches.flags,
    });
    look.plan = {
      drags: plan.drags,
      gain: plan.gain,
      planned: plan.planned,
      layout: plan.layout,
      used: plan.used,
      weights: plan.weights,
      measured: plan.measured,
      hours: openingHours(
        lockedCogSlots(then),
        layCogs(account, plan.layout).flagRate
      ),
      trashable: trashable(save, account, plan.used),
      opens,
      staying: plan.staying.length,
    };
  } catch (error) {
    look.plan = { failed: errorMessage(error) };
  }
  return {
    ...look,
    totalsUnknown: "unknown" in totals ? totals.unknown : null,
  };
};

export const orderJob = ({ save, layout, target }: OrderRequest): Order => {
  const there = new Set(layout);
  return {
    drags: orderDrags(
      save,
      constructionCogs(save),
      layout,
      target.map((id) => (there.has(id) ? id : EMPTY))
    ).drags,
  };
};

export const afterJob = (request: AfterRequest): After => {
  const account = accountOf(request);
  return {
    due: dueOf(request, account),
    rates: ratesOf(request, account),
    fills: fillsOf(request, account),
  };
};
