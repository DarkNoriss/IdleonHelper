// The `cauldrons` mode (#705): each full bar of a cauldron goes into the Boost
// or the new Bubble that the rules name, planned anew after each.
//
// Never a new Bubble where all are found: the game would count one it does not
// have. The Save can be older than the last find, but the size of a bar turns on
// how many are found, and the panel shows it.

import { BUBBLES_IN_CAULDRON } from "../../../../shared/alchemy/bubbles";
import {
  type BoostKind,
  barOf,
  type CauldronPlan,
  HIGHEST_BOOST,
} from "../../../../shared/alchemy/cauldron-jobs";
import {
  BREW_NEXT,
  cauldronName,
  whyNoBar,
} from "../../../../shared/alchemy/cauldron-words";
import {
  amountShown,
  shownAmount,
} from "../../../../shared/alchemy/shown-amount";
import {
  BUBBLES_PER_CAULDRON,
  type SavedCauldron,
} from "../../../../types/alchemy";
import { reachState } from "../../_shared/reach-state";
import { type Prepare, runOnce } from "./job";
import type { AlchemyMemory } from "./memory";
import {
  type Boost,
  boostPoint,
  brewPoint,
  readBoostProgress,
  readCauldronBars,
  readCauldronPanel,
  sidePoint,
} from "./panels";
import type { AnswerTo, CauldronsRequest } from "./planning-job";
import { pickStation } from "./posts-screen";
import {
  CannotTell,
  type ModeDeps,
  openTab,
  type ScreenDeps,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type CauldronsDeps = ModeDeps & {
  memory: AlchemyMemory;
  plan: (request: CauldronsRequest) => Promise<AnswerTo<CauldronsRequest>>;
};

/** Clicks on BREW of one cauldron in a row that the game does not show. */
const MOST_FOR_NOTHING = 3;
/** Times in a row a cauldron shows other numbers than were planned by. */
const MOST_PLANS_ON_ONE = 4;
/** Cauldrons left out in a row because the screen could not be told. */
const MOST_IN_DOUBT = 2;
/** Guess: bars of one Run. One that finds few Bubbles can have thousands. */
export const MOST_BARS = 200;

const times = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

// ── What to do next ─────────────────────────────────────────────────────────

type Planned = { cauldrons: SavedCauldron[]; plans: CauldronPlan[] };

const planNow = async ({
  memory,
  plan,
  save,
}: CauldronsDeps): Promise<Planned | string> => {
  const latest = save.latest();
  if (latest === null) {
    return "there is no Save any more";
  }
  const alchemy = memory.account(latest.save, memory.builtAt(latest));
  if (alchemy === null) {
    return "the Save holds no Alchemy";
  }
  const { cauldrons, payToWin } = alchemy;
  return {
    cauldrons,
    plans: await plan({ ask: "cauldrons", cauldrons, payToWin }),
  };
};

// ── In the game ─────────────────────────────────────────────────────────────

/** A bar as the panel prints it: two decimals below 10. */
const shownBar = (found: number): string => {
  const bar = barOf(found);
  return bar < 10 ? String(Math.round(bar * 100) / 100) : shownAmount(bar);
};

/** The Bubbles found, by the size of a bar; null for a size of none. */
const foundBy = (cauldron: number, bar: string): number | null => {
  const all = BUBBLES_IN_CAULDRON[cauldron]!;
  // The game counts every place that is not empty, also past its last Bubble.
  for (let found = 0; found <= BUBBLES_PER_CAULDRON; found++) {
    if (shownBar(found) === bar) {
      return Math.min(found, all);
    }
  }
  return null;
};

type Kind = NonNullable<CauldronPlan["next"]>;
type Step = { cauldron: number; kind: Kind };

/** What the open panel shows while it stands as the step wants it. */
type Shown = {
  found: number;
  bars: number;
  /** Of the Boost that is picked, on its side. */
  level: number | null;
  /** Of all four, on that side. */
  levels: Record<Boost, number> | null;
  isGrey: boolean;
};

const lookAt = async (
  { game }: Pick<ScreenDeps, "game">,
  { cauldron, kind }: Step
): Promise<Shown | Unread> => {
  const panel = await readCauldronPanel(game);
  if (panel?.cauldron !== cauldron) {
    return new Unread("its panel");
  }
  const isBubble = kind === "newBubble";
  if (panel.side !== (isBubble ? "bubble" : "boost")) {
    return new Unread("the side of its panel");
  }
  if (!isBubble && panel.boost !== kind) {
    return new Unread("the Boost that is picked");
  }
  const shown = await readCauldronBars(game, cauldron);
  if (shown === null) {
    return new Unread("its bars");
  }
  const found = foundBy(cauldron, shown.bar);
  if (found === null) {
    return new Unread("the size of its bar");
  }
  const { levels } = panel;
  if (!isBubble && (levels === null || Object.values(levels).includes(null))) {
    return new Unread("the levels of its Boosts");
  }
  return {
    found,
    bars: shown.bars,
    level: isBubble ? null : levels![kind],
    levels: isBubble ? null : (levels as Record<Boost, number>),
    isGrey: panel.brew !== "payable",
  };
};

const reach = async <S extends string>(
  deps: ScreenDeps,
  what: string,
  wanted: S,
  state: Pick<Parameters<typeof reachState<S>>[1], "read" | "click">
): Promise<void> => {
  const { answer, clicks } = await reachState<S>(deps, {
    ...state,
    isThere: (one) => one === wanted,
    options: SHORT_CLICK,
  });
  if (answer !== "there") {
    throw new CannotTell(
      `${what} cannot be picked: ${
        answer === "unchanged"
          ? `nothing changed after ${clicks} clicks`
          : "its panel does not read"
      }`
    );
  }
};

/** Opens the cauldron and picks the side and the Boost. */
const prepare = async (
  deps: ScreenDeps,
  { cauldron, kind }: Step
): Promise<void> => {
  const { game } = deps;
  await pickStation(deps, { at: "cauldron", cauldron });
  const panelNow = async () => {
    const panel = await readCauldronPanel(game);
    return panel?.cauldron === cauldron ? panel : null;
  };
  const side = kind === "newBubble" ? "bubble" : "boost";
  await reach(deps, `the side "${side}"`, side, {
    read: async () => (await panelNow())?.side ?? null,
    click: sidePoint(cauldron, side),
  });
  if (kind !== "newBubble") {
    await reach<Boost | "none">(deps, BREW_NEXT[kind], kind, {
      read: async () => (await panelNow())?.boost ?? null,
      click: boostPoint(cauldron, kind),
    });
  }
};

/** Whether the game took a bar. */
const isSpent = (before: Shown, now: Shown): boolean =>
  now.bars < before.bars ||
  now.found > before.found ||
  (now.level ?? 0) > (before.level ?? 0);

type Spent = {
  bars: number;
  found: number;
  boosts: Map<BoostKind, { from: number; to: number }>;
};
type Done = Map<number, Spent>;

const createBrewer = (deps: CauldronsDeps, done: Done) => {
  const { game, log, memory, now } = deps;
  let plansOnOne = { cauldron: -1, count: 0 };
  const forNothing = new Map<number, number>();

  /** The game shows other numbers than were planned by. */
  const planAgain = (cauldron: number): void => {
    plansOnOne =
      plansOnOne.cauldron === cauldron
        ? { cauldron, count: plansOnOne.count + 1 }
        : { cauldron, count: 1 };
    if (plansOnOne.count > MOST_PLANS_ON_ONE) {
      throw new CannotTell("its numbers go on changing");
    }
  };

  /** Keeps what the panel shows, with the progress stored in the Boosts: what
   *  is known of one whose level stands, and read for one that rose. */
  const saw = async (
    { cauldron, kind }: Step,
    shown: Shown,
    known: SavedCauldron
  ): Promise<void> => {
    const { found, bars, levels } = shown;
    const boosts: Partial<Record<Boost, SavedCauldron[Boost]>> = {};
    if (levels !== null) {
      for (const [boost, level] of Object.entries(levels) as [
        Boost,
        number,
      ][]) {
        if (level === known[boost].level && boost !== kind) {
          continue;
        }
        const progress =
          level >= HIGHEST_BOOST
            ? 0
            : await steady(
                deps,
                async () =>
                  (await readBoostProgress(game, cauldron, boost)) ??
                  new Unread("what is stored in a Boost")
              ).then(({ have }) => amountShown(have));
        boosts[boost] = { level, progress };
      }
    }
    memory.sawCauldron(
      cauldron,
      {
        ...boosts,
        bubblesFound: found,
        // What is brewed of the next bar is not known: half of it, so that no
        // rounding makes one bar more or less.
        progress: (bars + 0.5) * barOf(found),
      },
      now()
    );
  };

  /** One bar, or up to the point where a new plan is needed. */
  return async (step: Step, known: SavedCauldron): Promise<void> => {
    const { cauldron, kind } = step;
    await prepare(deps, step);
    const before = await steady(deps, () => lookAt(deps, step));
    const isAsPlanned =
      before.found === known.bubblesFound &&
      before.bars > 0 &&
      (before.levels === null ||
        Object.entries(before.levels).every(
          ([boost, level]) => level === known[boost as Boost].level
        ));
    if (!isAsPlanned) {
      await saw(step, before, known);
      planAgain(cauldron);
      return;
    }
    if (
      kind === "newBubble" &&
      before.found >= BUBBLES_IN_CAULDRON[cauldron]!
    ) {
      throw new CannotTell("every Bubble of it is found");
    }
    // Grey with a new Bubble says only that no Boost is picked.
    if (kind !== "newBubble" && before.isGrey) {
      throw new CannotTell("BREW is grey");
    }
    const entry: Spent = done.get(cauldron) ?? {
      bars: 0,
      found: 0,
      boosts: new Map(),
    };
    done.set(cauldron, entry);

    const lookAfter = () =>
      steady(
        deps,
        () => lookAt(deps, step),
        (seen) => isSpent(before, seen)
      );
    await game.click(brewPoint(cauldron), SHORT_CLICK);
    let after = await lookAfter();
    if (!isSpent(before, after)) {
      // Once another tab shows, the click has come or is lost.
      await openTab(deps, "liquid");
      await prepare(deps, step);
      after = await lookAfter();
    }
    if (
      after.found < before.found ||
      (after.level ?? 0) < (before.level ?? 0)
    ) {
      throw new Error(
        `the ${cauldronName(cauldron)} cauldron shows less than before a click on BREW`
      );
    }
    plansOnOne = { cauldron: -1, count: 0 };
    if (!isSpent(before, after)) {
      const count = (forNothing.get(cauldron) ?? 0) + 1;
      forNothing.set(cauldron, count);
      if (count === MOST_FOR_NOTHING) {
        throw new CannotTell(`no bar was spent after ${count} clicks`);
      }
      return;
    }
    forNothing.delete(cauldron);
    entry.bars++;
    entry.found += after.found - before.found;
    if (kind !== "newBubble" && after.level! > before.level!) {
      entry.boosts.set(kind, {
        from: entry.boosts.get(kind)?.from ?? before.level!,
        to: after.level!,
      });
    }
    for (let place = before.found; place < after.found; place++) {
      memory.sawLevel(BUBBLES_PER_CAULDRON * cauldron + place, 1, now());
    }
    if (after.found > before.found) {
      log("info", `the ${cauldronName(cauldron)} cauldron has a new Bubble`);
    }
    await saw(step, after, known);
  };
};

const spendThem = async (
  deps: CauldronsDeps,
  done: Done,
  leftOut: Set<number>
): Promise<string> => {
  const { log } = deps;
  const brew = createBrewer(deps, done);
  let inDoubt = 0;
  for (;;) {
    const planned = await planNow(deps);
    if (typeof planned === "string") {
      return planned;
    }
    const others = planned.plans.filter(
      ({ cauldron }) => !leftOut.has(cauldron)
    );
    const next = others.find(({ state }) => state === "todo");
    if (next === undefined) {
      const left =
        leftOut.size > 0 ? `${times(leftOut.size, "cauldron")} left out` : "";
      return others.length === 0
        ? left
        : [left, whyNoBar(others)].filter(Boolean).join(", and of the others ");
    }
    const spent = [...done.values()].reduce((sum, { bars }) => sum + bars, 0);
    if (spent >= MOST_BARS) {
      return `more are full, but one Run spends at most ${MOST_BARS}`;
    }
    const { cauldron } = next;
    try {
      await brew({ cauldron, kind: next.next! }, planned.cauldrons[cauldron]!);
      inDoubt = 0;
    } catch (error) {
      if (!(error instanceof CannotTell)) {
        throw error;
      }
      leftOut.add(cauldron);
      log(
        "warn",
        `leave the ${cauldronName(cauldron)} cauldron out: ${error.message}`
      );
      inDoubt++;
      if (inDoubt === MOST_IN_DOUBT) {
        throw new Error(
          `${times(inDoubt, "cauldron")} in a row had to be left`,
          { cause: error }
        );
      }
    }
  }
};

/** "Power 3 bars: 1 new Bubble, Boost Speed 12 to 14". */
const spentText = ([cauldron, { bars, found, boosts }]: [
  number,
  Spent,
]): string => {
  const rose = [
    ...(found > 0 ? [times(found, "new Bubble")] : []),
    ...[...boosts].map(
      ([kind, { from, to }]) => `${BREW_NEXT[kind]} ${from} to ${to}`
    ),
  ];
  return `${cauldronName(cauldron)} ${times(bars, "bar")}: ${
    rose.length > 0 ? rose.join(", ") : "nothing rose"
  }`;
};

/** The full bars of the cauldrons. */
export const cauldronsJob: Prepare<CauldronsDeps> = async (deps) => {
  const { log } = deps;
  const first = await planNow(deps);
  if (typeof first === "string") {
    log("warn", `no bar is spent: ${first}`);
    return { nothing: first, isKnown: false };
  }
  if (!first.plans.some(({ state }) => state === "todo")) {
    const isKnown = !first.plans.some(({ state }) => state === "unknown");
    const nothing = whyNoBar(first.plans);
    log(isKnown ? "info" : "warn", `no bar is spent: ${nothing}`);
    return { nothing, isKnown };
  }
  const done: Done = new Map();
  const leftOut = new Set<number>();
  let why = "it did not finish";
  return {
    play: async (inside) => {
      why = await spendThem(inside, done, leftOut);
    },
    report: () => {
      const all = [...done].filter(([, { bars }]) => bars > 0);
      const bars = all.reduce((sum, [, one]) => sum + one.bars, 0);
      log(
        "info",
        `spent ${times(bars, "bar")}${
          all.length > 0 ? ` (${all.map(spentText).join("; ")})` : ""
        }: ${why}`
      );
      return {
        why: bars > 0 ? `${times(bars, "bar")} spent: ${why}` : why,
        did: bars,
        leftOut: leftOut.size,
        rose: all.flatMap(([cauldron, { found, boosts }]) => [
          ...(found > 0
            ? [
                {
                  name: `new Bubbles of the ${cauldronName(cauldron)} cauldron`,
                  from: 0,
                  to: found,
                },
              ]
            : []),
          ...[...boosts].map(([kind, { from, to }]) => ({
            name: `${cauldronName(cauldron)} ${BREW_NEXT[kind]}`,
            from,
            to,
          })),
        ]),
      };
    },
  };
};

/** Spends the full bars of the cauldrons. Without one it says why and sends no
 *  input. */
export const runCauldrons = (deps: CauldronsDeps): Promise<void> =>
  runOnce(deps, cauldronsJob);
