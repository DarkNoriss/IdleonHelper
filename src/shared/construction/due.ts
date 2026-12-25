/**
 * What is due in Construction now, and why, or why not; what comes later; and
 * when Construction Auto runs next (#521, #476). One decision for Construction
 * Auto and the page alike. What a Save says of it is read once (`dueSave`: it
 * ranks the Buildings and the Cogs, so in a worker); the rest is cheap, plans
 * nothing and never reads the clock. Times are in ms by our clock.
 */
import type { AtLeast, ConstructionSave } from "@/types/construction-save";
import { JEWEL_COG_NEEDS_WAITING, jewelCogsLeft } from "../daily-allowance";
import { CLOUD_WRITE_INTERVAL_MS, newestCount } from "../save-lag";
import {
  COST_CRUNCHER,
  JELLYFISH_SLOT,
  BUILDINGS,
  planBuildings,
  saltPrice,
} from "./buildings";
import { hoursToOpen, lockedCogSlots, openingHours } from "./cog-slots";
import { LEAST_GAIN } from "./goal";
import { HUNT_ROOM } from "./hunt";
import {
  type ConstructionCogs,
  constructionCogs,
  layCogs,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";
import { freeSparePlaces, sparePlacesKeptFree } from "./spare-places";
import { surplusCogs } from "./surplus";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** How far past a Save its rates are trusted: the game writes a newer one well
 *  before. Else it is closed, and what comes in then is not known. */
export const TRUSTED_MS = 2 * CLOUD_WRITE_INTERVAL_MS;

/** From one Construction Cycle to the next. */
const REGULAR_MS = 4 * HOUR_MS;
/** At least that much between two, also when something is full sooner. */
const LEAST_BETWEEN_MS = HOUR_MS;
/** A look takes no input. */
const LOOK_MS = HOUR_MS;
/** After the last drag a newer Save shows the board by then. */
const NEWER_SAVE_MS = CLOUD_WRITE_INTERVAL_MS + MINUTE_MS;
const SHORTEST_WAIT_MS = MINUTE_MS;

/** For `backOffWait`: after a Run in which a job failed, and after one that
 *  Frozen Frames ended. */
export const FAILED_WAIT = { firstMinutes: 5, maxMinutes: 60 } as const;
export const FROZEN_WAIT = { firstMinutes: 1, maxMinutes: 10 } as const;

/** Construction Auto's jobs, in the order it plays them. */
export const CONSTRUCTION_JOBS = [
  "buildings",
  "flags",
  "trash",
  "board",
  "collect",
] as const;
export type ConstructionJob = (typeof CONSTRUCTION_JOBS)[number];

/** Which jobs Construction Auto does; the others are the player's. */
export type ConstructionSwitches = Readonly<Record<ConstructionJob, boolean>>;

export const ALL_JOBS: ConstructionSwitches = {
  buildings: true,
  flags: true,
  trash: true,
  board: true,
  collect: true,
};

/** A Building in a Build slot. */
type Levelling = {
  building: number;
  /** Whether it is a reason to come when full: in a Trimmed slot, or in any
   *  when there is none. Null when the Save does not prove which. */
  counts: boolean | null;
  full: boolean;
  /** From the Save on, by today's build rate; null when unknown, and for one
   *  that is full or at its highest level. */
  hours: number | null;
};

/** What the Save says that the decision needs. */
export type DueSave = {
  /** Whether the Codex opens Construction for the character played last. */
  open: boolean | null;
  /** When the app got the Save. The game's clock can be hours behind ours. */
  receivedAt: number | null;
  /** The daily reset. */
  resetAt: number | null;
  /** Whether a part of a rate is unknown, so that its times are the longest. */
  atMost: { buildRate: boolean; flaggyRate: boolean };
  buildings: {
    levelling: Levelling[];
    /** The Unpaid levels, and whether the salts are there for each alone. */
    unpaid: { building: number; payable: boolean | null }[];
    /** Empty Build slots that a Building should have. */
    toFill: number;
    /** Whether every Building is at its highest level as far as known. */
    allHighest: boolean;
    unread: number;
    slotsUnread: boolean;
  };
  flags: {
    /** The locked Cog slots a Flag stands on. */
    standing: { full: boolean; hours: number }[];
    notPlaced: number;
    unread: number;
    /** Locked Cog slots without a Flag that one may stand on. */
    waiting: number;
    /** Of all locked ones: may a Flag stand there. */
    locked: { takesFlag: boolean }[];
    locksUnread: number;
    sideColumnsOpen: boolean | null;
    /** Those not full, with the Flags on the cheapest places, by today's
     *  Flaggy rate. */
    opening: { slot: number; place: number; hours: number }[];
  };
  /** The ids of the Surplus Cogs, those the plan uses too. */
  surplus: number[];
  collect: {
    jewelCogsLeft: number | null;
    /** By maker: Nooby, Decent, Superb, Ulti. */
    waiting: (number | null)[];
    free: { atLeast: number; atMost: number };
    keptFree: number | null;
  };
};

/** What the decision needs of a plan for that Save. */
export type DuePlan =
  | {
      drags: number;
      /** Of the whole goal: 0.01 is 1%. */
      gain: number;
      /** The ids of the Cogs that are not to be trashed. */
      used: readonly number[];
      /** Hours from the Save on until each Cog slot opens with the plan. */
      hours: ReadonlyMap<number, number>;
    }
  | "pending"
  | "failed";

export type DueReason =
  | { kind: "full"; buildings: number[]; byNow: boolean }
  | { kind: "payable"; buildings: number[] }
  | { kind: "emptySlots"; count: number }
  /** `byNow`: not in the Save yet, but by its rates. */
  | { kind: "flagsFull"; count: number; byNow: boolean }
  | { kind: "flagsNotPlaced"; count: number }
  | { kind: "surplus"; count: number }
  | { kind: "betterBoard"; drags: number; gain: number }
  | { kind: "jewelCogs"; count: number }
  /** Free Spare places above those kept free. */
  | { kind: "room"; count: number };

export type NotDueReason =
  | {
      kind:
        /** The player's: its switch is off. */
        | "off"
        /** The Cog hunt's, while one is on. */
        | "hunting"
        /** Construction itself, for the character played last. */
        | "locked"
        | "allHighest"
        | "levelling"
        | "allOpen"
        | "sideColumnsLocked"
        | "filling"
        | "noSurplus"
        | "goodBoard"
        | "noJewelLeft"
        | "tooFewUltis"
        | "noFreePlace"
        | "nothingWaits";
    }
  | { kind: "fullNotTrimmed" | "saltsMissing"; buildings: number[] }
  | { kind: "littleRoom"; room: number };

/** What keeps a job from its turn that the Save alone does not say. */
export type Hold =
  /** Where the Cogs lie shows only in a Save written from now on. */
  | "newerSave"
  /** The totals on the screen were not those of the rules (ADR 0065). */
  | "formulaOff"
  /** The totals cannot be checked by this Save. */
  | "totalsUnknown";

export type UnknownReason =
  | {
      kind:
        | "openUnknown"
        | "maybeFull"
        | "buildSlotsUnread"
        | "sideColumnsUnknown"
        | "planning"
        | "noPlan"
        | "jewelCogsUnknown"
        | "waitingUnknown"
        | "freeUnknown"
        | "keptFreeUnknown"
        | Hold;
    }
  | { kind: "trimmedUnknown" | "saltsUnknown"; buildings: number[] }
  | { kind: "buildingsUnread" | "locksUnread" | "flagsUnread"; count: number };

/** `due` is null when it cannot be told; Construction Auto then leaves the
 *  job. Never without a reason. */
export type Verdict =
  | { due: true; why: DueReason[] }
  | { due: false; why: NotDueReason[] }
  | { due: null; why: UnknownReason[] };

export type Verdicts = Record<ConstructionJob, Verdict>;

// ── What the Save says ──────────────────────────────────────────────────────

/** 1 or more proves the first Build slot Trimmed. With none proven it is
 *  Trimmed or no slot is, and it counts both ways. */
const countsWhenFull = (
  slot: number,
  { atLeast, exact }: AtLeast
): boolean | null =>
  slot < Math.max(1, atLeast) || (exact && atLeast === 0)
    ? true
    : exact
      ? false
      : null;

const buildingsOf = (
  save: ConstructionSave,
  buildRate: number,
  trimmedSlots?: number
): DueSave["buildings"] => {
  const plan = planBuildings(save, { buildRate, trimmedSlots });
  const inOrder = new Set(plan.order.map(({ building }) => building));
  const paid = new Set(plan.pay.map(({ building }) => building));
  const wanted = new Set(
    plan.slots.map(({ wanted: to }) =>
      typeof to === "object" ? to?.building : undefined
    )
  );
  const isLeftOver = plan.order.some(
    ({ building, state }) => state === "open" && !wanted.has(building)
  );
  const mayPay = (building: number, level: number): boolean | null => {
    const cruncher = save.buildings[COST_CRUNCHER]?.level ?? null;
    const there = save.salts[BUILDINGS[building]!.salt - 1] ?? null;
    return paid.has(building)
      ? true
      : cruncher === null || there === null
        ? null
        : there >= saltPrice(building, level, cruncher);
  };
  const unpaid = save.buildings.flatMap(({ building, level, unpaid: is }) =>
    is && level !== null ? [{ building, payable: mayPay(building, level) }] : []
  );
  return {
    levelling: plan.slots.flatMap(({ slot, now }) => {
      if (now === null || now === "empty") {
        return [];
      }
      const { building, hoursToFull } = now;
      const full = plan.finish.includes(building);
      return [
        {
          building,
          counts: countsWhenFull(slot, plan.trimmedSlots),
          full,
          hours: !full && inOrder.has(building) ? hoursToFull : null,
        },
      ];
    }),
    unpaid,
    toFill: plan.slots.filter(
      ({ owned, now, wanted: to }) =>
        owned && now === "empty" && to !== null && to !== "empty"
    ).length,
    allHighest: plan.order.length === 0 && unpaid.length === 0,
    unread: save.buildings.filter(
      ({ level, unpaid: is }) => level === null || is === null
    ).length,
    slotsUnread: plan.slots.some(
      ({ slot, owned, now }) =>
        now === null ||
        // Whether an empty one is there matters only with a Building for it.
        (owned === null &&
          isLeftOver &&
          (slot !== JELLYFISH_SLOT || save.bonuses.yellowJellyfish === 0))
    ),
  };
};

const flagsOf = (
  save: ConstructionSave,
  rateAt: (slot: number) => number
): DueSave["flags"] => {
  const locks = lockedCogSlots(save);
  const flagged = new Set(save.flags);
  const isFull = ({ filled, price }: (typeof locks)[number]) => filled >= price;
  const hours = openingHours(locks, rateAt);
  return {
    standing: locks
      .filter(({ slot }) => flagged.has(slot))
      .map((lock) => ({
        full: isFull(lock),
        hours: hoursToOpen(lock, rateAt(lock.slot)),
      })),
    notPlaced: save.flags.filter((flag) => flag === "none").length,
    unread: save.flags.filter((flag) => flag === null).length,
    waiting: locks.filter(
      ({ slot, takesFlag }) => takesFlag && !flagged.has(slot)
    ).length,
    locked: locks.map(({ takesFlag }) => ({ takesFlag })),
    locksUnread: [...save.board, ...save.sideColumns].filter(
      ({ open }) => open === null
    ).length,
    sideColumnsOpen: save.sideColumnsOpen,
    opening: locks.flatMap((lock) => {
      const time = hours.get(lock.slot);
      return time === undefined || isFull(lock)
        ? []
        : [{ slot: lock.slot, place: lock.place, hours: time }];
    }),
  };
};

/** Read it in a worker. `receivedAt` is when the app got the Save. After a
 *  Run did something, give it the Save with that put into it. */
export const dueSave = (
  save: ConstructionSave,
  receivedAt: number | null,
  {
    account = constructionCogs(save),
    trimmedSlots,
  }: {
    account?: ConstructionCogs;
    /** As counted on the screen; the Save proves only some of them. */
    trimmedSlots?: number;
  } = {}
): DueSave => {
  const board = layCogs(account);
  const { secondsToReset } = save.daily;
  const buildRate = account.unknown.cogs.some(
    (place) => place < SPARE_FROM || place >= SIDE_FROM
  );
  return {
    open: save.open,
    receivedAt,
    resetAt:
      receivedAt === null || secondsToReset === null
        ? null
        : receivedAt + secondsToReset * 1000,
    atMost: {
      buildRate,
      flaggyRate: buildRate || account.unknown.gemFlaggyRate,
    },
    buildings: buildingsOf(save, board.rates().buildRate, trimmedSlots),
    flags: flagsOf(save, board.flagRate),
    surplus: surplusCogs(save, account).map((place) => account.layout[place]!),
    collect: {
      jewelCogsLeft: jewelCogsLeft(save.daily),
      waiting: save.makers.map(({ waiting }) => waiting),
      free: freeSparePlaces(save),
      keptFree: sparePlacesKeptFree(save.daily),
    },
  };
};

/** With the Jewel Cogs left as the game showed them, while a Save may not show
 *  them yet. */
export const withJewelCogsSeen = (
  save: DueSave,
  seen: { left: number; seenAt: number } | null
): DueSave => ({
  ...save,
  collect: {
    ...save.collect,
    jewelCogsLeft: newestCount(seen, {
      left: save.collect.jewelCogsLeft,
      at: save.receivedAt,
    }),
  },
});

/** `hours` from the Save on; null when there is no telling. */
const timeOf = (
  { receivedAt }: Pick<DueSave, "receivedAt">,
  hours: number | null
): number | null =>
  receivedAt === null || hours === null || !Number.isFinite(hours)
    ? null
    : receivedAt + hours * HOUR_MS;

// ── The jobs ────────────────────────────────────────────────────────────────

/** The strongest there is: one reason to come, else what is not known, else
 *  why not. */
const verdictOf = (
  due: readonly (DueReason | false)[],
  unknown: readonly (UnknownReason | false)[],
  not: readonly (NotDueReason | false)[]
): Verdict => {
  const reasons = due.filter((why) => why !== false);
  if (reasons.length > 0) {
    return { due: true, why: reasons };
  }
  const open = unknown.filter((why) => why !== false);
  return open.length > 0
    ? { due: null, why: open }
    : { due: false, why: not.filter((why) => why !== false) };
};

type Fullness = "full" | "byNow" | "maybe" | "no";

const fullnessAt = (
  save: DueSave,
  now: number,
  { full, hours }: { full: boolean; hours: number | null }
): Fullness => {
  const at = timeOf(save, hours);
  return full
    ? "full"
    : at === null || at > now
      ? "no"
      : at - save.receivedAt! <= TRUSTED_MS
        ? "byNow"
        : "maybe";
};

const buildingsDue = (save: DueSave, now: number): Verdict => {
  const { allHighest, levelling, slotsUnread, toFill, unpaid, unread } =
    save.buildings;
  const those = (counts: boolean | null, ...states: Fullness[]): number[] =>
    levelling
      .filter(
        (one) =>
          one.counts === counts && states.includes(fullnessAt(save, now, one))
      )
      .map(({ building }) => building);
  const waiting = (payable: boolean | null): number[] =>
    unpaid.flatMap((one) => (one.payable === payable ? [one.building] : []));

  const full = those(true, "full");
  const byNow = those(true, "byNow");
  const unproven = those(null, "full", "byNow");
  const notTrimmed = those(false, "full");
  const [payable, short, unsure] = [true, false, null].map(waiting) as [
    number[],
    number[],
    number[],
  ];
  return verdictOf(
    [
      full.length > 0 && { kind: "full", buildings: full, byNow: false },
      byNow.length > 0 && { kind: "full", buildings: byNow, byNow: true },
      payable.length > 0 && { kind: "payable", buildings: payable },
      toFill > 0 && { kind: "emptySlots", count: toFill },
    ],
    [
      unproven.length > 0 && { kind: "trimmedUnknown", buildings: unproven },
      unsure.length > 0 && { kind: "saltsUnknown", buildings: unsure },
      those(true, "maybe").length > 0 && { kind: "maybeFull" },
      unread > 0 && { kind: "buildingsUnread", count: unread },
      slotsUnread && { kind: "buildSlotsUnread" },
    ],
    allHighest
      ? [{ kind: "allHighest" }]
      : notTrimmed.length + short.length === 0
        ? [{ kind: "levelling" }]
        : [
            notTrimmed.length > 0 && {
              kind: "fullNotTrimmed",
              buildings: notTrimmed,
            },
            short.length > 0 && { kind: "saltsMissing", buildings: short },
          ]
  );
};

const flagsDue = (save: DueSave, now: number): Verdict => {
  const { locked, locksUnread, notPlaced, sideColumnsOpen, standing } =
    save.flags;
  const count = (fullness: Fullness): number =>
    standing.filter((flag) => fullnessAt(save, now, flag) === fullness).length;
  const toPlace = Math.min(notPlaced, save.flags.waiting);
  const isNoneFor = locked.every(({ takesFlag }) => !takesFlag);
  return verdictOf(
    [
      count("full") > 0 && {
        kind: "flagsFull",
        count: count("full"),
        byNow: false,
      },
      count("byNow") > 0 && {
        kind: "flagsFull",
        count: count("byNow"),
        byNow: true,
      },
      toPlace > 0 && { kind: "flagsNotPlaced", count: toPlace },
    ],
    [
      save.flags.unread > 0 && {
        kind: "flagsUnread",
        count: save.flags.unread,
      },
      // Without a Flag to place, or one that stands there, it does not matter.
      locksUnread > 0 &&
        notPlaced + standing.length > 0 && {
          kind: "locksUnread",
          count: locksUnread,
        },
      isNoneFor &&
        locked.length > 0 &&
        sideColumnsOpen === null && {
          kind: "sideColumnsUnknown",
        },
      count("maybe") > 0 && { kind: "maybeFull" },
    ],
    [
      {
        kind: !isNoneFor
          ? "filling"
          : locked.length === 0
            ? "allOpen"
            : "sideColumnsLocked",
      },
    ]
  );
};

const withoutPlan = (plan: Extract<DuePlan, string>): UnknownReason => ({
  kind: plan === "pending" ? "planning" : "noPlan",
});

const trashDue = ({ surplus }: DueSave, plan: DuePlan): Verdict => {
  if (typeof plan === "string") {
    return verdictOf(
      [],
      [surplus.length > 0 && withoutPlan(plan)],
      [{ kind: "noSurplus" }]
    );
  }
  const used = new Set(plan.used);
  const { length } = surplus.filter((id) => !used.has(id));
  return verdictOf(
    [length > 0 && { kind: "surplus", count: length }],
    [],
    [{ kind: "noSurplus" }]
  );
};

const boardDue = (plan: DuePlan): Verdict =>
  typeof plan === "string"
    ? { due: null, why: [withoutPlan(plan)] }
    : plan.drags > 0 && plan.gain >= LEAST_GAIN
      ? {
          due: true,
          why: [{ kind: "betterBoard", drags: plan.drags, gain: plan.gain }],
        }
      : { due: false, why: [{ kind: "goodBoard" }] };

const jewelCogsDue = ({ collect }: DueSave): Verdict => {
  const { free, jewelCogsLeft: left, waiting } = collect;
  const ultis = waiting.at(-1) ?? null;
  const not: NotDueReason["kind"] | null =
    left === 0
      ? "noJewelLeft"
      : ultis !== null && ultis < JEWEL_COG_NEEDS_WAITING
        ? "tooFewUltis"
        : free.atMost === 0
          ? "noFreePlace"
          : null;
  if (not !== null) {
    return { due: false, why: [{ kind: not }] };
  }
  return left === null || ultis === null || free.atLeast === 0
    ? {
        due: null,
        why: [
          {
            kind:
              left === null || ultis === null
                ? "jewelCogsUnknown"
                : "freeUnknown",
          },
        ],
      }
    : { due: true, why: [{ kind: "jewelCogs", count: left }] };
};

/** The hunt: the free Spare places are filled down to those kept free. */
const huntDue = ({ collect }: DueSave): Verdict => {
  const { free, keptFree, waiting } = collect;
  if (waiting.every((n) => n === 0)) {
    return { due: false, why: [{ kind: "nothingWaits" }] };
  }
  // None at all is kept free with fewer places than that.
  if (free.atMost < HUNT_ROOM + (keptFree ?? 0)) {
    return {
      due: false,
      why: [
        {
          kind: "littleRoom",
          room: Math.max(0, free.atMost - (keptFree ?? 0)),
        },
      ],
    };
  }
  if (keptFree === null) {
    return { due: null, why: [{ kind: "keptFreeUnknown" }] };
  }
  const room = free.atLeast - keptFree;
  if (room < HUNT_ROOM) {
    return { due: null, why: [{ kind: "freeUnknown" }] };
  }
  return waiting.some((n) => n !== null && n > 0)
    ? { due: true, why: [{ kind: "room", count: room }] }
    : { due: null, why: [{ kind: "waitingUnknown" }] };
};

const collectDue = (save: DueSave): Verdict => {
  const parts = [jewelCogsDue(save), huntDue(save)];
  return verdictOf(
    parts.flatMap((part) => (part.due ? part.why : [])),
    parts.flatMap((part) => (part.due === null ? part.why : [])),
    parts.flatMap((part) => (part.due === false ? part.why : []))
  );
};

export type DueInput = {
  save: DueSave;
  plan: DuePlan;
  now: number;
  /** All on when left out. */
  switches?: ConstructionSwitches;
  /** Of the collecting only the day's Jewel Cogs count, not the hunt. */
  jewelCogsOnly?: boolean;
  /** A Cog hunt is on: trash, board and collect are its (ADR 0083). */
  isHunting?: boolean;
  holds?: { trash?: Hold | null; board?: Hold | null };
};

/** Which jobs are due now, each with its reasons. */
export const decideDue = ({
  save,
  plan,
  now,
  switches = ALL_JOBS,
  jewelCogsOnly = false,
  isHunting = false,
  holds = {},
}: DueInput): Verdicts => {
  const unlessHeld = (hold: Hold | null | undefined, verdict: Verdict) =>
    hold && verdict.due !== false
      ? ({ due: null, why: [{ kind: hold }] } satisfies Verdict)
      : verdict;
  const unlessOff = (job: ConstructionJob, decide: () => Verdict): Verdict =>
    !switches[job]
      ? { due: false, why: [{ kind: "off" }] }
      : save.open === false
        ? { due: false, why: [{ kind: "locked" }] }
        : save.open === null
          ? { due: null, why: [{ kind: "openUnknown" }] }
          : isHunting && job !== "buildings" && job !== "flags"
            ? { due: false, why: [{ kind: "hunting" }] }
            : decide();
  return {
    buildings: unlessOff("buildings", () => buildingsDue(save, now)),
    flags: unlessOff("flags", () => flagsDue(save, now)),
    trash: unlessOff("trash", () =>
      unlessHeld(holds.trash, trashDue(save, plan))
    ),
    board: unlessOff("board", () => unlessHeld(holds.board, boardDue(plan))),
    collect: unlessOff("collect", () =>
      jewelCogsOnly ? jewelCogsDue(save) : collectDue(save)
    ),
  };
};

// ── Later ───────────────────────────────────────────────────────────────────

export type LaterEvent =
  /** It can be past: a newer Save knows. */
  | { kind: "reset"; at: number }
  | {
      kind: "building";
      building: number;
      at: number;
      /** `at` is the latest: a part of the rate is unknown. */
      atMost: boolean;
    }
  | {
      kind: "cogSlot";
      /** Where it is, as an index of `CogO`. */
      place: number;
      at: number;
      atMost: boolean;
      /** Once the plan's board is laid. */
      planned: boolean;
    };

const soonest = <T extends { at: number }>(events: readonly T[]): T | null =>
  events.reduce<T | null>(
    (first, one) => (first === null || one.at < first.at ? one : first),
    null
  );

/** The next Building to be full where that counts. */
const nextBuilding = (save: DueSave, after: number) =>
  soonest(
    save.buildings.levelling.flatMap(({ building, counts, hours }) => {
      const at = timeOf(save, hours);
      return counts && at !== null && at > after ? [{ building, at }] : [];
    })
  );

/** The next Cog slot to open: with the plan's board when it moves a Cog. */
const nextCogSlot = (save: DueSave, plan: DuePlan, after: number) => {
  const planned = typeof plan !== "string" && plan.drags > 0;
  const next = soonest(
    save.flags.opening.flatMap(({ slot, place, hours }) => {
      const at = timeOf(save, planned ? (plan.hours.get(slot) ?? null) : hours);
      return at !== null && at > after ? [{ place, at }] : [];
    })
  );
  return next && { ...next, planned };
};

/** What comes by itself, soonest first. */
export const comingUp = ({
  save,
  plan,
  now,
}: Pick<DueInput, "save" | "plan" | "now">): LaterEvent[] => {
  const { atMost, resetAt } = save;
  const building = nextBuilding(save, now);
  const cogSlot = plan === "pending" ? null : nextCogSlot(save, plan, now);
  const events: LaterEvent[] = [];
  if (resetAt !== null) {
    events.push({ kind: "reset", at: resetAt });
  }
  if (building) {
    events.push({ kind: "building", ...building, atMost: atMost.buildRate });
  }
  if (cogSlot) {
    events.push({ kind: "cogSlot", ...cogSlot, atMost: atMost.flaggyRate });
  }
  return events.sort((a, b) => a.at - b.at);
};

// ── The next Run ────────────────────────────────────────────────────────────

export type NextRunInput = Omit<DueInput, "plan"> & {
  /** For the board as it lies after the Run; without one, by today's rate. */
  plan: DuePlan;
  /** What the look that ends this Run found. */
  found: "due" | "nothing";
  /** The end of the last Construction Cycle, this one too; not of a Run for
   *  some jobs only. Null before the first. */
  lastCycleAt: number | null;
  /** The last drag of a board that waits for a newer Save. */
  boardWaitsSince?: number | null;
  /** The jobs that failed, and `backOffWait` with FAILED_WAIT. */
  failed?: { jobs: readonly ConstructionJob[]; waitMinutes: number } | null;
  /** `backOffWait` with FROZEN_WAIT, when Frozen Frames ended the Run. */
  frozenMinutes?: number | null;
};

export type NextRun = {
  at: number;
  /** Which jobs it is for. */
  jobs: "all" | readonly ConstructionJob[];
  why:
    | "regular"
    | "flag"
    | "building"
    /** Nothing was due. */
    | "look"
    | "newerSave"
    | "failed"
    | "frozen";
};

/** When Construction Auto comes back, and for what (#476). */
export const nextRun = ({
  save,
  plan,
  now,
  switches = ALL_JOBS,
  found,
  lastCycleAt,
  boardWaitsSince = null,
  failed = null,
  frozenMinutes = null,
}: NextRunInput): NextRun => {
  if (frozenMinutes !== null) {
    return { at: now + frozenMinutes * MINUTE_MS, jobs: "all", why: "frozen" };
  }
  const runs: NextRun[] = [
    found === "nothing"
      ? { at: now + LOOK_MS, jobs: "all", why: "look" }
      : {
          at: lastCycleAt === null ? now : lastCycleAt + REGULAR_MS,
          jobs: "all",
          why: "regular",
        },
  ];
  // Of a time that has passed, the look said all there is to say.
  const after = found === "nothing" ? now : (lastCycleAt ?? now);
  const least = lastCycleAt === null ? now : lastCycleAt + LEAST_BETWEEN_MS;
  const flag = switches.flags && nextCogSlot(save, plan, after);
  const building = switches.buildings && nextBuilding(save, after);
  if (save.open !== false) {
    if (flag) {
      runs.push({ at: Math.max(flag.at, least), jobs: "all", why: "flag" });
    }
    if (building) {
      runs.push({
        at: Math.max(building.at, least),
        jobs: "all",
        why: "building",
      });
    }
  }
  if (boardWaitsSince !== null && switches.board) {
    runs.push({
      at: Math.max(boardWaitsSince + NEWER_SAVE_MS, now + SHORTEST_WAIT_MS),
      jobs: ["board"],
      why: "newerSave",
    });
  }
  const again = failed?.jobs.filter((job) => switches[job]) ?? [];
  if (failed && again.length > 0) {
    runs.push({
      at: now + failed.waitMinutes * MINUTE_MS,
      jobs: again,
      why: "failed",
    });
  }
  const first = soonest(runs)!;
  return { ...first, at: Math.max(now, first.at) };
};
