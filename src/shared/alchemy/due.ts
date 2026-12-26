/**
 * What is due in Alchemy now and when Alchemy Auto comes back (#645, #709). One
 * decision on plain data; what there is to do in each part is worked out from a
 * Save before it (`look.ts`), in a worker. It never reads the clock. Times are
 * in ms by our clock, but for a Game day: that goes by the game's, as the reset
 * that ends it.
 */

/** The jobs with a switch, in the order Alchemy Auto plays them. `attempts`
 *  joins with its mode (#707). */
export const ALCHEMY_JOBS = [
  "posts",
  "coins",
  "prisma",
  "particles",
  "cauldrons",
  "liquids",
  "vials",
  "bubbles",
] as const;
export type AlchemyJob = (typeof ALCHEMY_JOBS)[number];
export type AlchemySwitches = Record<AlchemyJob, boolean>;

/** The parts of an Alchemy Cycle, in the order they are played: two jobs have
 *  their turn twice. */
export const ALCHEMY_PARTS = [
  "sigils",
  "coins",
  "characters",
  "prisma",
  "particles",
  "cauldrons",
  "stored",
  "vials",
  "bubbles",
  "overflow",
] as const;
export type AlchemyPart = (typeof ALCHEMY_PARTS)[number];

const JOB_OF: Record<AlchemyPart, AlchemyJob> = {
  sigils: "posts",
  characters: "posts",
  coins: "coins",
  prisma: "prisma",
  particles: "particles",
  cauldrons: "cauldrons",
  stored: "liquids",
  overflow: "liquids",
  vials: "vials",
  bubbles: "bubbles",
};

/** The parts whose jobs are switched on. */
export const partsOn = (switches: AlchemySwitches): AlchemyPart[] =>
  ALCHEMY_PARTS.filter((part) => switches[JOB_OF[part]]);

// ── What a Run can be asked for ─────────────────────────────────────────────

/** By the name another part of the app asks with: the jobs, and the clicks that
 *  stored progress pays for alone. */
export const RUN_JOBS: Readonly<Record<string, readonly AlchemyPart[]>> = {
  ...Object.fromEntries(
    ALCHEMY_JOBS.map((job) => [
      job,
      ALCHEMY_PARTS.filter((part) => JOB_OF[part] === job),
    ])
  ),
  stored: ["stored"],
};

export const isRunJob = (name: string): boolean =>
  Object.hasOwn(RUN_JOBS, name);

/** The names of these parts: exactly them, so a job only with all it has. */
export const jobNames = (parts: readonly AlchemyPart[]): string[] => {
  const whole = ALCHEMY_JOBS.filter((job) =>
    RUN_JOBS[job]!.every((part) => parts.includes(part))
  );
  return [
    ...whole,
    ...(parts.includes("stored") && !whole.includes("liquids")
      ? ["stored"]
      : []),
  ];
};

// ── The Game day ────────────────────────────────────────────────────────────

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Whether a daily reset ends a later Game day than another one. The reset that
 *  a Save gives can differ by some seconds from Save to Save. */
export const isLaterDay = (reset: number, than: number): boolean =>
  reset > than + 12 * HOUR_MS;

/** What Alchemy Auto did of a Game day. */
export type AlchemyDay = {
  /** The daily reset that ends it. */
  reset: number;
  /** When the Cycle for everything ended; null before that. */
  fullAt: number | null;
  /** The parts that ended as done or had nothing due. */
  ended: readonly AlchemyPart[];
};

/** The day a Save belongs to: the one that is kept, or a new one. */
export const dayNow = (kept: AlchemyDay | null, reset: number): AlchemyDay =>
  kept === null || isLaterDay(reset, kept.reset)
    ? { reset, fullAt: null, ended: [] }
    : kept;

// ── What there is to do ─────────────────────────────────────────────────────

export type PartState = {
  state: "todo" | "nothing" | "locked" | "unknown";
  why: string;
};

/** What a Save and what was read since say there is to do. */
export type Look = {
  parts: Record<AlchemyPart, PartState>;
  /** Particle upgrades left today, and how many of them can be paid. */
  particles: { left: number; payable: number };
  /** When a Sigil has the charge for its next tier at the latest; null when
   *  none has it by itself. */
  sigilAt: number | null;
};

export type CycleCause =
  /** The first of a Game day. */
  | "newDay"
  | "regular"
  | "particles"
  /** Shortly before the Particle upgrades left are lost. */
  | "beforeReset"
  | "sigil"
  | "failed"
  /** Somebody asked for it. */
  | "asked";

/** For `backOffWait`: after a part failed, and after Frozen Frames. */
export const FAILED_WAIT = { firstMinutes: 5, maxMinutes: 60 } as const;
export const FROZEN_WAIT = { firstMinutes: 1, maxMinutes: 10 } as const;

const REGULAR_MS = 4 * HOUR_MS;
/** At least that much between two Alchemy Cycles. */
export const LEAST_BETWEEN_MS = 15 * MINUTE_MS;
/** A look takes no input. */
const LOOK_MS = HOUR_MS;
/** From the daily reset on, until a Save written after it is there. */
const NEW_DAY_LOOK_MS = 5 * MINUTE_MS;
const BEFORE_RESET_MS = 30 * MINUTE_MS;
/** Guess: the part of the Particle upgrades left that is worth a way. */
const WORTH_A_WAY = 1 / 4;

/** Done when it is there anyway, and no reason to come. */
const SMALL: readonly AlchemyPart[] = ["sigils", "characters", "stored"];

export type DueInput = {
  now: number;
  look: Look;
  /** Those switched on. */
  on: readonly AlchemyPart[];
  day: AlchemyDay;
  /** The daily reset by our clock; null when the Save does not say. */
  resetAt: number | null;
  /** What failed, and when it is tried again. */
  failed: { parts: readonly AlchemyPart[]; at: number } | null;
};

export type Due = { cause: CycleCause; parts: readonly AlchemyPart[] };

/** Whether no Save shows the Game day that has begun. */
export const isDayOver = ({
  now,
  resetAt,
}: Pick<DueInput, "now" | "resetAt">): boolean =>
  resetAt !== null && now >= resetAt;

/** Why an Alchemy Cycle would come now, and for which parts. null when nothing
 *  is due. */
export const decideDue = (input: DueInput): Due | null => {
  const { now, look, on, day, resetAt, failed } = input;
  // What the Save says is left was lost at the reset.
  if (isDayOver(input)) {
    return null;
  }
  const todo = on.filter((part) => look.parts[part].state === "todo");
  if (day.fullAt === null && todo.length > 0) {
    return { cause: "newDay", parts: on };
  }
  const again = failed?.parts.filter((part) => on.includes(part)) ?? [];
  if (failed && failed.at <= now && again.length > 0) {
    return { cause: "failed", parts: again };
  }
  const open = todo.filter((part) => !again.includes(part));
  if (
    day.fullAt !== null &&
    now >= day.fullAt + REGULAR_MS &&
    open.some((part) => part !== "particles" && !SMALL.includes(part))
  ) {
    return { cause: "regular", parts: on };
  }
  const small = on.filter((part) => SMALL.includes(part));
  if (open.includes("particles")) {
    const { left, payable } = look.particles;
    const parts = on.filter(
      (part) => part === "particles" || small.includes(part)
    );
    if (payable >= left * WORTH_A_WAY) {
      return { cause: "particles", parts };
    }
    if (resetAt !== null && now >= resetAt - BEFORE_RESET_MS) {
      return { cause: "beforeReset", parts };
    }
  }
  if (
    on.includes("sigils") &&
    !again.includes("sigils") &&
    look.sigilAt !== null &&
    look.sigilAt <= now
  ) {
    return { cause: "sigil", parts: small };
  }
  return null;
};

// ── When it comes back ──────────────────────────────────────────────────────

export type NextRun = {
  at: number;
  why:
    | Exclude<CycleCause, "asked">
    /** To look at the Save again. */
    | "look"
    | "noSave"
    /** The Save is from before the app or the game started. */
    | "newerSave"
    | "frozen";
};

/** When it comes back after a look, by what stands then. Only the first is
 *  told: the Save is looked at again by then. */
export const nextRun = (
  input: DueInput & { lastCycleAt: number | null }
): NextRun => {
  const { now, look, on, day, resetAt, failed, lastCycleAt } = input;
  const runs: NextRun[] = [{ at: now + LOOK_MS, why: "look" }];
  if (resetAt !== null) {
    runs.push({
      at: isDayOver(input) ? now + NEW_DAY_LOOK_MS : resetAt,
      why: "newDay",
    });
  }
  if (failed?.parts.some((part) => on.includes(part))) {
    runs.push({ at: Math.max(now, failed.at), why: "failed" });
  }
  const least = Math.max(now, (lastCycleAt ?? 0) + LEAST_BETWEEN_MS);
  const later = (at: number, why: NextRun["why"]): void => {
    if (at > now) {
      runs.push({ at: Math.max(at, least), why });
    }
  };
  const due = decideDue(input);
  if (due !== null && due.cause !== "failed" && due.cause !== "asked") {
    runs.push({ at: least, why: due.cause });
  }
  if (day.fullAt !== null) {
    later(day.fullAt + REGULAR_MS, "regular");
  }
  if (
    resetAt !== null &&
    on.includes("particles") &&
    look.parts.particles.state === "todo"
  ) {
    later(resetAt - BEFORE_RESET_MS, "beforeReset");
  }
  if (look.sigilAt !== null && on.includes("sigils")) {
    later(look.sigilAt, "sigil");
  }
  return runs.reduce((first, one) => (one.at < first.at ? one : first));
};

/** The two times that need no look. */
export const nextWithoutLook = (
  now: number,
  why: "noSave" | "newerSave"
): NextRun => ({
  at: now + (why === "noSave" ? 5 : 1) * MINUTE_MS,
  why,
});
