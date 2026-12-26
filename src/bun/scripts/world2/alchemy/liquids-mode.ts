// The `liquids` mode (#702): one click wherever stored progress already pays for
// a Cap or Rate level, then only liquid that would run over.
//
// The button is never held: held, it can empty the liquid. Even a short click
// can take two, so each counts as that. DECANT and a box go out only on the
// panel of their own liquid, read right before the click: the same point is
// another button on the panel of another one.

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
  TOO_COARSE,
} from "../../../../shared/alchemy/liquid-words";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import {
  amountShown,
  shownStep,
} from "../../../../shared/alchemy/shown-amount";
import type { AlchemyData, ProgressLevel } from "../../../../types/alchemy";
import { reachState } from "../../_shared/reach-state";
import { type Prepare, runOnce } from "./job";
import type { AlchemyMemory } from "./memory";
import {
  decantPoint,
  liquidBoxPoint,
  type LiquidPanel,
  readLiquidHeld,
  readLiquidPanel,
} from "./panels";
import type { AnswerTo, LiquidsPlan, LiquidsRequest } from "./planning-job";
import { BESIDE, keepOffPanels, pickStation, withFrame } from "./posts-screen";
import {
  CannotTell,
  type ModeDeps,
  openTab,
  type ScreenDeps,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type LiquidsDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: LiquidsRequest) => Promise<AnswerTo<LiquidsRequest>>;
};

/** The clicks on DECANT that this Run may still send, for both halves. */
type Limit = { readonly most: number; left: number };
type PourDeps = LiquidsDeps & { limit: Limit };
const limitText = ({ most }: Limit): string =>
  `this Run was started for at most ${times(most, "click")}`;

/** What is paid already, and what would run over: Alchemy Auto plays them at
 *  two places in its order. */
export type LiquidsHalf = "stored" | "overflow";

/** Clicks in a row on one upgrade that brought no level. */
const MOST_FOR_NOTHING = 3;
/** Upgrades left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;
/** Times the panel is opened to pick one upgrade. */
const MOST_VISITS = 3;
/** Clicks of one Run for liquid that would run over. No more runs over in a day
 *  than comes in, and a click takes at least one. 120 a day is 5 an hour: a
 *  guess at the most for an account whose Equinox upgrade does not take it. At
 *  the two that a click is planned as, 60. The rest is left to the next Run. */
export const MOST_OVERFLOW_CLICKS = 60;
/** A liquid is shown with one decimal under 100. */
const DECIMAL = 0.1;
/** From 1,000 on the last digit shown is worth more than a click takes. The
 *  stored progress on the panel is shown in the same way. */
const isCoarse = (held: number): boolean => shownStep(held) > 0;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

/** One of the eight. */
type Upgrade = { liquid: number; upgrade: LiquidUpgrade };
const keyOf = ({ liquid, upgrade }: Upgrade): string => `${upgrade} ${liquid}`;
const nameOf = ({ liquid, upgrade }: Upgrade): string =>
  `${LIQUID_UPGRADE[upgrade]} of liquid ${liquid + 1}`;

// ── What there is to do ─────────────────────────────────────────────────────

type Planned = { alchemy: AlchemyData; day: LiquidsPlan };
type Shown = { have: number; full: number };
/** With the levels of Cap and Rate. */
type Held = Shown & Pick<LiquidPanel, "cap" | "rate">;
/** What the panel of each liquid showed; null for one that did not read. */
type Seen = ReadonlyMap<number, Held | null>;
const NOTHING_SEEN: Seen = new Map();

/** Without the real cap of a liquid the least one counts: what runs over by
 *  that is only worth a look. Of what is held the lesser counts, the Save's or
 *  the panel's: either can be behind. */
const planNow = async (
  { memory, plan, save }: LiquidsDeps,
  settings: AlchemySettings,
  seen: Seen = NOTHING_SEEN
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
      alchemy: {
        ...alchemy,
        liquids: alchemy.liquids.map((one, liquid) => {
          const held = seen.get(liquid);
          return !held || one === null || one === "locked"
            ? one
            : {
                ...one,
                // Rounded up in the game.
                amount: Math.min(one.amount, held.have - shownStep(held.have)),
              };
        }),
      },
      wishes: wishesOf(settings),
      particleUpgradesADay: parseParticleUpgrades(latest.save).aDay,
      caps: alchemy.liquids.map((one, liquid) => {
        const held = seen.get(liquid);
        return held !== undefined
          ? (held?.full ?? null)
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

const openLiquid = (deps: ScreenDeps, liquid: number): Promise<void> =>
  pickStation(keepOffPanels(deps), { at: "liquid", liquid });

/** Closes the panel. The game takes its input in the order it was sent, as far
 *  as is known: once the other tab shows, no click from before is on its way. */
const leave = (deps: ScreenDeps): Promise<void> => openTab(deps, BESIDE.liquid);

/** The panel of this liquid as two new Frames show it, or it throws. */
const ownPanel = (
  deps: ScreenDeps,
  liquid: number,
  isDone: (panel: LiquidPanel) => boolean
): Promise<LiquidPanel> => {
  const { game, frameOf } = withFrame(deps.game);
  return steady<LiquidPanel>(
    deps,
    async () => {
      const panel = await readLiquidPanel(game);
      return panel?.liquid === liquid ? panel : new Unread("its panel");
    },
    isDone,
    frameOf
  );
};

/** Picks Cap or Rate on the open panel, and gives the clicks it took. */
const pickBox = async (
  deps: ScreenDeps,
  { liquid, upgrade }: Upgrade
): Promise<number> => {
  let sent = 0;
  const click: ScreenDeps["game"]["click"] = async (point, options) => {
    const { picked } = await ownPanel(
      deps,
      liquid,
      (panel) => panel.picked !== null
    );
    if (picked === null) {
      throw new CannotTell("what is picked does not read");
    }
    // By now an earlier click shows: another one would drop it.
    if (picked !== upgrade) {
      sent++;
      await deps.game.click(point, options);
    }
  };
  try {
    const { answer, clicks } = await reachState(
      { ...deps, game: { click } },
      {
        read: async () => {
          const panel = await readLiquidPanel(deps.game);
          return panel?.liquid === liquid ? panel.picked : null;
        },
        isThere: (picked) => picked === upgrade,
        click: liquidBoxPoint(liquid, upgrade),
        options: SHORT_CLICK,
      }
    );
    if (answer === "there") {
      return sent;
    }
    throw new CannotTell(
      `it cannot be picked: ${
        answer === "unchanged"
          ? `nothing changed after ${clicks} clicks`
          : "its panel does not read"
      }`
    );
  } catch (error) {
    if (error instanceof CannotTell && sent > 0) {
      await leave(deps);
    }
    throw error;
  }
};

/** Opens the liquid and picks Cap or Rate. After more than one click on the box
 *  one of them can still be on its way, so it leaves the panel and starts
 *  anew: that point is DECANT or a box on the panels of other liquids. */
const pickUpgrade = async (deps: ScreenDeps, one: Upgrade): Promise<void> => {
  for (let visit = 1; visit <= MOST_VISITS; visit++) {
    await openLiquid(deps, one.liquid);
    if ((await pickBox(deps, one)) <= 1) {
      return;
    }
    await leave(deps);
  }
  throw new CannotTell(
    "it cannot be picked: the game loses its clicks, or shows them late"
  );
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

/** One click on DECANT, with this upgrade picked on the panel of its liquid. */
const decant = async (
  deps: PourDeps,
  one: Upgrade,
  entry: Poured
): Promise<void> => {
  const { game, limit, memory, now } = deps;
  const { liquid, upgrade } = one;
  const { picked, decant: button } = await ownPanel(
    deps,
    liquid,
    (panel) => panel.picked === upgrade && panel.decant === "payable"
  );
  if (picked !== upgrade || button !== "payable") {
    throw new CannotTell(
      `${picked === upgrade ? "DECANT does not take a click" : "it is not picked any more"}, so none was sent`
    );
  }
  if (limit.left <= 0) {
    throw new Error(limitText(limit));
  }
  // Also one that the game loses.
  limit.left--;
  entry.clicks++;
  entry.isRead = false;
  // Before the click, as a stop can come right after it.
  memory.spent(
    { particles: 0, liquids: [{ liquid, amount: MOST_LIQUID_A_CLICK }] },
    now()
  );
  await game.click(decantPoint(liquid), SHORT_CLICK);
};

/** What was sent into an upgrade, also by a Run that ends early. */
type Poured = Upgrade & {
  clicks: number;
  /** Liquid that went beside what the clicks can take. */
  extra: number;
  from: number;
  to: number;
  /** Whether the level was read after the last click. */
  isRead: boolean;
};
type Done = Map<string, Poured>;

const count = (done: Done, one: Upgrade, level: number): Poured => {
  const entry = done.get(keyOf(one)) ?? {
    ...one,
    clicks: 0,
    extra: 0,
    from: level,
    to: level,
    isRead: true,
  };
  done.set(keyOf(one), entry);
  return entry;
};

const sawLevel = (entry: Poured, level: number | null): void => {
  if (level !== null) {
    entry.to = Math.max(entry.to, level);
    entry.isRead = true;
  }
};

/** "Cap of liquid 1: level 12 to 15, 1 click". */
const pouredText = (one: Poured): string =>
  `${nameOf(one)}: ${
    one.to > one.from ? `level ${one.from} to ${one.to}` : `still ${one.from}`
  }${one.isRead ? "" : " when last read"}, ${times(one.clicks, "click")}`;

/** Ends the Run when more went than the clicks can take: what DECANT does is
 *  then not what is known of it, so no Run clicks it before the app restarts. */
const checkTaken = (
  { memory, now }: LiquidsDeps,
  entry: Poured,
  fell: number,
  clicks: number
): void => {
  const most = clicks * MOST_LIQUID_A_CLICK;
  if (fell <= most + DECIMAL) {
    return;
  }
  const amount = Math.ceil(fell - most);
  entry.extra += amount;
  memory.spent(
    { particles: 0, liquids: [{ liquid: entry.liquid, amount }] },
    now()
  );
  const why = `${nameOf(entry)}: ${times(clicks, "click")} took more than the ${most} liquid they can take, so no more are sent`;
  memory.stopDecant(why);
  throw new Error(why);
};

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

// ── What is held ────────────────────────────────────────────────────────────

/** By two new Frames: a game that stalls is waited for. */
const readHeld = (
  deps: ScreenDeps,
  liquid: number,
  isDone?: (held: Held) => boolean
): Promise<Held> => {
  // The number is the last thing read, so it is its Frame that counts.
  const { game, frameOf } = withFrame(deps.game, true);
  return steady<Held>(
    deps,
    async () => {
      const panel = await readLiquidPanel(game);
      const held =
        panel?.liquid === liquid ? await readLiquidHeld(game, liquid) : null;
      return panel === null || held === null
        ? new Unread("what is held and the cap")
        : {
            have: amountShown(held.have),
            full: amountShown(held.cap),
            cap: panel.cap,
            rate: panel.rate,
          };
    },
    isDone,
    frameOf
  );
};

/** What is held before a click for stored progress. null where the game does
 *  not show what the click takes: then it counts as the most one can take. */
const heldToCheck = async (
  deps: LiquidsDeps,
  liquid: number
): Promise<number | null> => {
  try {
    const { have } = await readHeld(deps, liquid);
    return isCoarse(have) ? null : have;
  } catch (error) {
    if (!(error instanceof CannotTell)) {
      throw error;
    }
    deps.log(
      "warn",
      `liquid ${liquid + 1}: ${error.message}, so what the next click takes is not checked`
    );
    return null;
  }
};

// ── What is paid already ────────────────────────────────────────────────────

const raiseStored = async (
  deps: PourDeps,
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
    const before = await heldToCheck(deps, step.liquid);
    await decant(deps, step, entry);
    const to = await levelAfter(deps, step, level);
    sawLevel(entry, to);
    if (to > level) {
      forNothing.delete(key);
      saw(to, progressAfter({ level, progress: known.progress }, to));
    }
    if (before !== null) {
      const { have } = await readHeld(deps, step.liquid);
      checkTaken(deps, entry, before - have, 1);
    }
    if (to === level) {
      // It may still come, and must not meet another box by then.
      await leave(deps);
      const nothing = (forNothing.get(key) ?? 0) + 1;
      forNothing.set(key, nothing);
      if (nothing === MOST_FOR_NOTHING) {
        throw new CannotTell(`no level came after ${nothing} clicks`);
      }
    }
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
    if (deps.limit.left <= 0) {
      const rest = day.stored.clicks
        .filter((one) => !leftOut.has(keyOf(one)))
        .map((one) => `${times(one.levels, "level")} of ${nameOf(one)}`);
      return `${limitText(deps.limit)}, stored progress still pays for ${rest.join(", ")}`;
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

const spendOverflow = async (
  deps: PourDeps,
  settings: AlchemySettings,
  done: Done,
  leftOut: Set<string>
): Promise<string> => {
  const { limit, log, memory, now } = deps;
  const least = await planNow(deps, settings);
  if (typeof least === "string") {
    return least;
  }
  if (limit.left <= 0) {
    return least.day.overflow.because === null
      ? `${limitText(limit)}, liquid that may run over was not looked at`
      : OVERFLOW_BECAUSE[least.day.overflow.because];
  }
  const doubt = createDoubt(deps);
  const seen = new Map<number, Held | null>();
  /** The liquids of this half, told at its end. */
  const notPoured = new Set<number>();
  for (const { liquid } of least.day.overflow.spends) {
    try {
      await openLiquid(deps, liquid);
      // The cap is rounded up in the game: a little less seems to run over.
      seen.set(liquid, await readHeld(deps, liquid));
      doubt.sure();
    } catch (error) {
      seen.set(liquid, null);
      leftOut.add(`liquid ${liquid}`);
      notPoured.add(liquid);
      doubt.leaveOut(`liquid ${liquid + 1}`, error);
    }
  }
  const planned = await planNow(deps, settings, seen);
  if (typeof planned === "string") {
    return planned;
  }
  const { alchemy, day } = planned;
  const { spends, because } = day.overflow;
  if (because !== null) {
    return OVERFLOW_BECAUSE[because];
  }

  /** Each click once: one that is lost only leaves a little more. What is held
   *  is read after each, and no click goes out that could take it below
   *  `floor`, or whose effect would not show. */
  const pour = async (
    one: Upgrade,
    clicks: number,
    floor: number
  ): Promise<void> => {
    await pickUpgrade(deps, one);
    const level = await levelBefore(deps, one);
    let { have } = await readHeld(deps, one.liquid);
    const start = have;
    const entry = count(done, one, level);
    /** Clicks since one showed. */
    let unseen = 0;
    try {
      for (
        let sent = 1;
        sent <= clicks && have - MOST_LIQUID_A_CLICK >= floor - DECIMAL;
        sent++
      ) {
        if (isCoarse(have)) {
          throw new CannotTell(TOO_COARSE);
        }
        await decant(deps, one, entry);
        const before = have;
        const after = await readHeld(
          deps,
          one.liquid,
          (held) => held.have < before
        );
        ({ have } = after);
        sawLevel(entry, after[one.upgrade]);
        checkTaken(deps, entry, before - have, unseen + 1);
        unseen = have < before ? 0 : unseen + 1;
        if (unseen >= MOST_FOR_NOTHING) {
          throw new CannotTell(
            `what is held does not fall after ${unseen} clicks`
          );
        }
      }
    } finally {
      // Until it is read again, what is stored is not known.
      memory.sawLiquidLevel(
        one.liquid,
        one.upgrade,
        { level: entry.to, progress: null },
        now()
      );
    }
    const { level: to } = await steady(deps, () => lookAt(deps, one));
    sawLevel(entry, to);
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
    if (to === level && have >= start) {
      log("warn", `${nameOf(one)}: the game does not show that a click landed`);
    }
  };

  let left = MOST_OVERFLOW_CLICKS;
  let missing = 0;
  let isNew = false;
  for (const { amount, ...one } of spends) {
    const held = seen.get(one.liquid);
    if (!held) {
      // A newer Save brought it: its real cap was not looked at.
      isNew = true;
      continue;
    }
    if (isCoarse(held.have)) {
      // The screen could be told, so this is no failure.
      notPoured.add(one.liquid);
      log("info", `leave liquid ${one.liquid + 1} out: ${TOO_COARSE}`);
      continue;
    }
    const wanted = Math.floor(amount / MOST_LIQUID_A_CLICK);
    const clicks = Math.min(left, limit.left, wanted);
    missing += wanted - clicks;
    left -= clicks;
    if (clicks > 0) {
      try {
        await pour(one, clicks, held.have - amount);
        doubt.sure();
      } catch (error) {
        leftOut.add(keyOf(one));
        notPoured.add(one.liquid);
        doubt.leaveOut(nameOf(one), error);
      }
      // A click that did not show may still come.
      await leave(deps);
    }
  }
  const ends = [
    ...(missing > 0
      ? [
          limit.left <= 0
            ? `${limitText(limit)}, ${times(missing, "click")} more would go into what runs over`
            : `more would run over, but one Run sends at most ${MOST_OVERFLOW_CLICKS} clicks for that`,
        ]
      : []),
    ...(notPoured.size > 0
      ? [`${times(notPoured.size, "liquid")} that may run over left out`]
      : []),
    ...(isNew
      ? ["more would run over by a newer Save, which is left to the next Run"]
      : []),
  ];
  return ends.length > 0 ? ends.join(", and ") : "nothing more would run over";
};

// ── The mode ────────────────────────────────────────────────────────────────

const BOTH: readonly LiquidsHalf[] = ["stored", "overflow"];

/** The liquid that goes into Cap and Rate. */
export const liquidsJob =
  (
    settings: AlchemySettings,
    halves: readonly LiquidsHalf[] = BOTH,
    mostClicks = Number.POSITIVE_INFINITY
  ): Prepare<LiquidsDeps> =>
  async (deps) => {
    const { log } = deps;
    const stopped = deps.memory.decantStopped();
    if (stopped !== null) {
      log("warn", `no liquid goes into Cap or Rate: ${stopped}`);
      return { nothing: stopped, isKnown: true };
    }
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
      play: async (opened) => {
        const inside: PourDeps = {
          ...opened,
          limit: { most: mostClicks, left: mostClicks },
        };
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
        const most = all.reduce(
          (sum, one) => sum + one.clicks * MOST_LIQUID_A_CLICK + one.extra,
          0
        );
        log(
          "info",
          `at most ${most} liquid went into Cap and Rate${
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
 *  input. `mostClicks` is for a try in the game: no more clicks on DECANT go
 *  out, whether they land or not. */
export const runLiquids = (
  deps: LiquidsDeps,
  settings: AlchemySettings,
  halves: readonly LiquidsHalf[] = BOTH,
  mostClicks = Number.POSITIVE_INFINITY
): Promise<void> => runOnce(deps, liquidsJob(settings, halves, mostClicks));
