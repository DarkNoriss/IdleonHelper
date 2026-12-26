// The `liquids` mode (#702): one click wherever stored progress already pays for
// a Cap or Rate level, then only liquid that would run over.
//
// The button is never held: held, it can empty the liquid. Even a short click
// can take two, so each counts as that.

import { parseParticleUpgrades } from "../../../../parsers/particle-upgrades";
import {
  type LiquidUpgrade,
  MOST_LIQUID_A_CLICK,
  progressAfter,
  type StoredClick,
} from "../../../../shared/alchemy/liquid-jobs";
import {
  LIQUID_UPGRADE,
  OVERFLOW_BECAUSE,
  STORED_BECAUSE,
} from "../../../../shared/alchemy/liquid-words";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import { amountShown } from "../../../../shared/alchemy/shown-amount";
import type { AlchemyData, ProgressLevel } from "../../../../types/alchemy";
import { reachState } from "../../_shared/reach-state";
import { type Prepare, runOnce } from "./job";
import type { AlchemyMemory } from "./memory";
import {
  decantPoint,
  liquidBoxPoint,
  readLiquidHeld,
  readLiquidPanel,
} from "./panels";
import type { AnswerTo, LiquidsPlan, LiquidsRequest } from "./planning-job";
import { pickStation } from "./posts-screen";
import {
  CannotTell,
  type ModeDeps,
  type ScreenDeps,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type LiquidsDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: LiquidsRequest) => Promise<AnswerTo<LiquidsRequest>>;
};

/** What is paid already, and what would run over: Alchemy Auto plays them at
 *  two places in its order. */
export type LiquidsHalf = "stored" | "overflow";

/** Clicks in a row on one upgrade that brought no level. */
const MOST_FOR_NOTHING = 3;
/** Upgrades left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;
/** Guess: clicks of one Run for liquid that would run over. */
export const MOST_OVERFLOW_CLICKS = 200;
const BETWEEN_CLICKS_MS = 50;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

/** One of the eight. */
type Upgrade = { liquid: number; upgrade: LiquidUpgrade };
const keyOf = ({ liquid, upgrade }: Upgrade): string => `${upgrade} ${liquid}`;
const nameOf = ({ liquid, upgrade }: Upgrade): string =>
  `${LIQUID_UPGRADE[upgrade]} of liquid ${liquid + 1}`;

// ── What there is to do ─────────────────────────────────────────────────────

type Planned = { alchemy: AlchemyData; day: LiquidsPlan };
/** The caps that the game showed; null for one that did not read. */
type Caps = ReadonlyMap<number, number | null>;
const NO_CAPS: Caps = new Map();

/** Without the real cap of a liquid the least one counts: what runs over by
 *  that is only worth a look. */
const planNow = async (
  { memory, plan, save }: LiquidsDeps,
  settings: AlchemySettings,
  caps: Caps = NO_CAPS
): Promise<Planned | string> => {
  const latest = save.latest();
  if (latest === null) {
    return "there is no Save any more";
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  if (alchemy === null) {
    return "the Save holds no Alchemy";
  }
  return {
    alchemy,
    day: await plan({
      ask: "liquids",
      alchemy,
      wishes: wishesOf(settings),
      particleUpgradesADay: parseParticleUpgrades(latest.save).aDay,
      caps: alchemy.liquids.map((one, liquid) => {
        const seen = caps.get(liquid);
        return seen !== undefined
          ? seen
          : one === null || one === "locked"
            ? null
            : one.cap.atLeast;
      }),
    }),
  };
};

const knownLevel = (
  { liquids }: AlchemyData,
  { liquid, upgrade }: Upgrade
): ProgressLevel => {
  const saved = liquids[liquid];
  return saved === null || saved === undefined || saved === "locked"
    ? { level: null, progress: null }
    : saved[`${upgrade}Level`];
};

// ── In the game ─────────────────────────────────────────────────────────────

/** Opens the liquid and picks Cap or Rate. */
const pickUpgrade = async (deps: ScreenDeps, one: Upgrade): Promise<void> => {
  const { liquid, upgrade } = one;
  await pickStation(deps, { at: "liquid", liquid });
  const { answer, clicks } = await reachState(deps, {
    read: async () => {
      const panel = await readLiquidPanel(deps.game);
      return panel?.liquid === liquid ? panel.picked : null;
    },
    isThere: (picked) => picked === upgrade,
    click: liquidBoxPoint(liquid, upgrade),
    options: SHORT_CLICK,
  });
  if (answer !== "there") {
    throw new CannotTell(
      `it cannot be picked: ${
        answer === "unchanged"
          ? `nothing changed after ${clicks} clicks`
          : "its panel does not read"
      }`
    );
  }
};

/** Its level, while its own panel shows it as the one that is picked. */
const lookAt = async (
  { game }: Pick<ScreenDeps, "game">,
  { liquid, upgrade }: Upgrade
): Promise<{ level: number; isPayable: boolean } | Unread> => {
  const panel = await readLiquidPanel(game);
  if (panel?.liquid !== liquid || panel.picked !== upgrade) {
    return new Unread("its panel");
  }
  const level = panel[upgrade];
  return level === null
    ? new Unread("its level")
    : panel.decant === null
      ? new Unread("DECANT")
      : { level, isPayable: panel.decant === "payable" };
};

/** The level before a click, when DECANT takes one. */
const levelBefore = async (deps: ScreenDeps, one: Upgrade): Promise<number> => {
  const { level, isPayable } = await steady(
    deps,
    () => lookAt(deps, one),
    (seen) => seen.isPayable
  );
  if (!isPayable) {
    throw new CannotTell("DECANT is grey");
  }
  return level;
};

/** The level once it rose, or as it stays. */
const levelAfter = async (
  deps: ScreenDeps,
  one: Upgrade,
  before: number
): Promise<number> => {
  const { level } = await steady(
    deps,
    () => lookAt(deps, one),
    (seen) => seen.level > before
  );
  if (level < before) {
    throw new Error(`${nameOf(one)} reads level ${level} after ${before}`);
  }
  return level;
};

const decant = async (
  { game, memory, now }: LiquidsDeps,
  liquid: number
): Promise<void> => {
  // Before the click, as a stop can come right after it.
  memory.spent(
    { particles: 0, liquids: [{ liquid, amount: MOST_LIQUID_A_CLICK }] },
    now()
  );
  await game.click(decantPoint(liquid), SHORT_CLICK);
};

/** What was sent into an upgrade, also by a Run that ends early. */
type Poured = Upgrade & { clicks: number; from: number; to: number };
type Done = Map<string, Poured>;

const count = (done: Done, one: Upgrade, level: number): Poured => {
  const entry = done.get(keyOf(one)) ?? {
    ...one,
    clicks: 0,
    from: level,
    to: level,
  };
  done.set(keyOf(one), entry);
  return entry;
};

/** "Cap of liquid 1: level 12 to 15, 1 click". */
const pouredText = (one: Poured): string =>
  `${nameOf(one)}: ${
    one.to > one.from ? `level ${one.from} to ${one.to}` : `still ${one.from}`
  }, ${times(one.clicks, "click")}`;

/** Leaves out what cannot be told, and ends when that goes on. */
const createDoubt = ({ log }: LiquidsDeps) => {
  let inARow = 0;
  return {
    sure: (): void => {
      inARow = 0;
    },
    leaveOut: (what: string, error: unknown): void => {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      log("warn", `leave ${what} out: ${error.message}`);
      inARow++;
      if (inARow === MOST_IN_DOUBT) {
        throw new Error(`${inARow} liquids or upgrades in a row did not read`, {
          cause: error,
        });
      }
    },
  };
};

// ── What is paid already ────────────────────────────────────────────────────

const raiseStored = async (
  deps: LiquidsDeps,
  settings: AlchemySettings,
  done: Done,
  leftOut: Set<string>
): Promise<string> => {
  const { log, memory, now } = deps;
  const forNothing = new Map<string, number>();
  const doubt = createDoubt(deps);

  const raise = async (
    step: StoredClick,
    known: ProgressLevel
  ): Promise<void> => {
    const key = keyOf(step);
    const saw = (level: number, progress: number | null) =>
      memory.sawLiquidLevel(
        step.liquid,
        step.upgrade,
        { level, progress },
        now()
      );
    await pickUpgrade(deps, step);
    const level = await levelBefore(deps, step);
    if (known.level === null || known.progress === null) {
      throw new CannotTell("its stored progress is not known");
    }
    if (level < known.level) {
      throw new CannotTell(
        `its level reads ${level}, less than the ${known.level} it had`
      );
    }
    if (level > known.level) {
      log(
        "info",
        `${nameOf(step)} is at ${level} by now, not ${known.level}: what is still stored is not known`
      );
      saw(level, null);
      return;
    }
    const entry = count(done, step, level);
    entry.clicks++;
    await decant(deps, step.liquid);
    const to = await levelAfter(deps, step, level);
    if (to === level) {
      const nothing = (forNothing.get(key) ?? 0) + 1;
      forNothing.set(key, nothing);
      if (nothing === MOST_FOR_NOTHING) {
        throw new CannotTell(`no level came after ${nothing} clicks`);
      }
      return;
    }
    forNothing.delete(key);
    entry.to = to;
    saw(to, progressAfter({ level, progress: known.progress }, to));
  };

  for (;;) {
    const planned = await planNow(deps, settings);
    if (typeof planned === "string") {
      return planned;
    }
    const { alchemy, day } = planned;
    const step = day.stored.clicks.find((one) => !leftOut.has(keyOf(one)));
    if (step === undefined) {
      return leftOut.size > 0
        ? `${times(leftOut.size, "upgrade")} left out`
        : STORED_BECAUSE[day.stored.because ?? "noneStored"];
    }
    try {
      await raise(step, knownLevel(alchemy, step));
      doubt.sure();
    } catch (error) {
      leftOut.add(keyOf(step));
      doubt.leaveOut(nameOf(step), error);
    }
  }
};

// ── What would run over ─────────────────────────────────────────────────────

type Held = { have: string; cap: string };
const readHeld = (
  deps: ScreenDeps,
  liquid: number,
  isDone?: (held: Held) => boolean
): Promise<Held> =>
  steady<Held>(
    deps,
    async () => {
      const panel = await readLiquidPanel(deps.game);
      const held =
        panel?.liquid === liquid
          ? await readLiquidHeld(deps.game, liquid)
          : null;
      return held ?? new Unread("what is held and the cap");
    },
    isDone
  );

const spendOverflow = async (
  deps: LiquidsDeps,
  settings: AlchemySettings,
  done: Done,
  leftOut: Set<string>
): Promise<string> => {
  const { log, memory, now, wait } = deps;
  const least = await planNow(deps, settings);
  if (typeof least === "string") {
    return least;
  }
  const doubt = createDoubt(deps);
  const caps = new Map<number, number | null>();
  for (const { liquid } of least.day.overflow.spends) {
    try {
      await pickStation(deps, { at: "liquid", liquid });
      // Rounded up in the game: then a little less seems to run over.
      caps.set(liquid, amountShown((await readHeld(deps, liquid)).cap));
      doubt.sure();
    } catch (error) {
      caps.set(liquid, null);
      leftOut.add(`liquid ${liquid}`);
      doubt.leaveOut(`liquid ${liquid + 1}`, error);
    }
  }
  const planned = await planNow(deps, settings, caps);
  if (typeof planned === "string") {
    return planned;
  }
  const { alchemy, day } = planned;
  const { spends, because } = day.overflow;
  if (because !== null) {
    return OVERFLOW_BECAUSE[because];
  }

  /** Each click once: one that is lost only leaves a little more. */
  const pour = async (one: Upgrade, clicks: number): Promise<void> => {
    await pickUpgrade(deps, one);
    const level = await levelBefore(deps, one);
    const before = await readHeld(deps, one.liquid);
    const entry = count(done, one, level);
    let sent = 0;
    try {
      for (; sent < clicks; sent++) {
        const seen = await lookAt(deps, one);
        if (seen instanceof Unread || !seen.isPayable) {
          await levelBefore(deps, one);
        }
        entry.clicks++;
        await decant(deps, one.liquid);
        await wait(BETWEEN_CLICKS_MS);
      }
    } finally {
      // Until it is read again, what is stored is not known.
      memory.sawLiquidLevel(
        one.liquid,
        one.upgrade,
        { level, progress: null },
        now()
      );
    }
    const after = await readHeld(
      deps,
      one.liquid,
      ({ have }) => have !== before.have
    );
    const { level: to } = await steady(deps, () => lookAt(deps, one));
    entry.to = Math.max(entry.to, to);
    const known = knownLevel(alchemy, one);
    memory.sawLiquidLevel(
      one.liquid,
      one.upgrade,
      {
        level: to,
        // Some of the clicks may be lost, so none of them counts.
        progress:
          known.level === level && known.progress !== null
            ? progressAfter({ level, progress: known.progress }, to, 0)
            : null,
      },
      now()
    );
    if (to === level && after.have === before.have) {
      log("warn", `${nameOf(one)}: the game does not show that a click landed`);
    }
  };

  let left = MOST_OVERFLOW_CLICKS;
  let missing = 0;
  for (const { amount, ...one } of spends) {
    const wanted = Math.floor(amount / MOST_LIQUID_A_CLICK);
    const clicks = Math.min(left, wanted);
    missing += wanted - clicks;
    left -= clicks;
    if (clicks > 0) {
      try {
        await pour(one, clicks);
        doubt.sure();
      } catch (error) {
        leftOut.add(keyOf(one));
        doubt.leaveOut(nameOf(one), error);
      }
    }
  }
  return missing > 0
    ? `more would run over, but one Run sends at most ${MOST_OVERFLOW_CLICKS} clicks for that`
    : "nothing more would run over";
};

// ── The mode ────────────────────────────────────────────────────────────────

const BOTH: readonly LiquidsHalf[] = ["stored", "overflow"];

/** The liquid that goes into Cap and Rate. */
export const liquidsJob =
  (
    settings: AlchemySettings,
    halves: readonly LiquidsHalf[] = BOTH
  ): Prepare<LiquidsDeps> =>
  async (deps) => {
    const { log } = deps;
    const first = await planNow(deps, settings);
    if (typeof first === "string") {
      log("warn", `no liquid goes into Cap or Rate: ${first}`);
      return { nothing: first, isKnown: false };
    }
    const { stored, overflow } = first.day;
    const has = (half: LiquidsHalf) => halves.includes(half);
    if (
      !(has("stored") && stored.clicks.length > 0) &&
      !(has("overflow") && overflow.spends.length > 0)
    ) {
      const nothing = [
        ...(has("stored") && stored.because
          ? [STORED_BECAUSE[stored.because]]
          : []),
        ...(has("overflow") && overflow.because
          ? [OVERFLOW_BECAUSE[overflow.because]]
          : []),
      ].join(", and ");
      const isKnown = !(
        (has("stored") && stored.state === "unknown") ||
        (has("overflow") && overflow.state === "unknown")
      );
      log(
        isKnown ? "info" : "warn",
        `no liquid goes into Cap or Rate: ${nothing}`
      );
      return { nothing, isKnown };
    }
    const done: Done = new Map();
    const leftOut = new Set<string>();
    const ends: string[] = [];
    return {
      play: async (inside) => {
        if (has("stored")) {
          ends.push(await raiseStored(inside, settings, done, leftOut));
        }
        if (has("overflow")) {
          ends.push(await spendOverflow(inside, settings, done, leftOut));
        }
      },
      report: () => {
        const all = [...done.values()].filter(({ clicks }) => clicks > 0);
        const clicks = all.reduce((sum, one) => sum + one.clicks, 0);
        const why = ends.length > 0 ? ends.join(", and ") : "it did not finish";
        log(
          "info",
          `at most ${clicks * MOST_LIQUID_A_CLICK} liquid went into Cap and Rate${
            all.length > 0 ? ` (${all.map(pouredText).join("; ")})` : ""
          }: ${why}`
        );
        return {
          why,
          did: clicks,
          leftOut: leftOut.size,
          rose: all.flatMap((one) =>
            one.to > one.from
              ? [{ name: nameOf(one), from: one.from, to: one.to }]
              : []
          ),
        };
      },
    };
  };

/** Puts liquid into Cap and Rate. Without a reason to it says why and sends no
 *  input. */
export const runLiquids = (
  deps: LiquidsDeps,
  settings: AlchemySettings,
  halves: readonly LiquidsHalf[] = BOTH
): Promise<void> => runOnce(deps, liquidsJob(settings, halves));
