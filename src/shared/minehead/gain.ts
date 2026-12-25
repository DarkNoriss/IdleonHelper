/**
 * What Minehead Auto gained (#573, by the ways of #548): the Strength now
 * against that of the Untouched upgrades and of the guide's order, and whether
 * the games played fit the model that Strength comes from. Worked out from the
 * summaries and what is kept beside them.
 *
 * It simulates games for seconds: for `scripts/minehead-gain.ts`, never for
 * the view or the main process (ADR 0014).
 */
import type { MineheadCycleSummary } from "./cycle-summary";
import { gameKit, type OutsideGame } from "./game";
import { buyByTheGuide } from "./guide-order";
import type { PlayedGame } from "./played-game";
import {
  baseDamageWith,
  depthCharges,
  type MineheadAccount,
  nextOpponent,
  upgradeCost,
  upgradeQuantity,
  withLevels,
} from "./rules";
import { createStrengthMeter } from "./strength";
import { UPGRADE } from "./tables";

const DAY_MS = 24 * 60 * 60_000;

export const VERDICT_GAMES = 30;
export const VERDICT_DAYS = 30;
/** With more days without a Minehead Cycle in the last 30, buying and playing
 *  are not proven. */
export const MOST_IDLE_DAYS = 3;
/** The model fails when so little comes up less often than this by it. */
const LEAST_LIKELY = 0.01;
/** The same as standard deviations below the mean: 1% of a normal
 *  distribution, which the HP taken in 30 games comes near to. */
const MOST_BELOW = 2.326;
/** A chance rests on 10,000 simulated games, so none is surer than that. */
const SUREST = 1 - 1 / 10_000;
/** More games than a plan's 2,000, and every Play rule. */
const GAIN_GAMES = 10_000;

type Levels = readonly (number | null)[];

/** What the game showed last, with the levels of then. */
export type MeasuredNow = {
  baseDamage: number;
  account: MineheadAccount;
  serverCost: number | null;
};

export type GainInput = {
  cycles: readonly MineheadCycleSummary[];
  /** The Untouched upgrades; null when the Script never bought anything. */
  untouched: { upgradeLevels: Levels } | null;
  measured: MeasuredNow | null;
  /** Simulated games for one Strength. */
  games?: number;
};

// ── Strength ────────────────────────────────────────────────────────────────

export type StrengthGap =
  | "nothingBought"
  | "levels"
  | "measured"
  | "outside"
  | "opponent";

export type StrengthGain = {
  /** All in HP, with today's bonuses from outside and against the Depth
   *  Charges of the next Opponent. */
  now: number;
  untouched: number;
  /** For the same Mine Currency; null when the Research level is not known. */
  guide: number | null;
  /** What Minehead Auto worked out itself in its newest Minehead Cycle. */
  kept: number | null;
};

const NO_CUTS = {
  superBit66: false,
  cloud41: false,
  emporium45: false,
  legendTalent40: 0,
};

/**
 * What a game takes from outside, by the newest one whose upgrades are known:
 * the last of its Minehead Cycle, and lost, so that nothing was bought after
 * it. The Depth Charges are worked out for another Opponent.
 */
const outsideOf = (
  cycles: readonly MineheadCycleSummary[],
  account: MineheadAccount,
  opponent: number
): OutsideGame | null => {
  for (const { games, after } of cycles.toReversed()) {
    const game = games.at(-1);
    if (game?.result !== "lost" || game.takenOver) {
      continue;
    }
    const combo = upgradeQuantity(UPGRADE.bigHitCombos, {
      ...account,
      upgradeLevels: [...after.levels],
    });
    if (combo === null) {
      continue;
    }
    const { kit } = game;
    const more =
      depthCharges(opponent, NO_CUTS)! - depthCharges(game.opponent, NO_CUTS)!;
    return {
      depthCharges: Math.max(1, kit.depthCharges + more),
      // Rounded, as the kit has it as a share
      square146: Math.max(0, Math.round(1e6 * (100 * kit.combo - combo)) / 1e6),
      square166: kit.squareSaves,
    };
  }
  return null;
};

/**
 * The Mine Currency that led from the Untouched upgrades to the levels now, by
 * the rules and without the Sushi Station's discount: that is a factor on every
 * cost, so it changes nothing for whoever spends the same. Levels from outside
 * the Minehead Cycles (the `buy` mode, the player) are in it.
 */
const spentOn = (
  start: MineheadAccount,
  cycles: readonly MineheadCycleSummary[],
  costServerValue: number | undefined
): { spent: number; account: MineheadAccount } | null => {
  let account = start;
  let spent = 0;
  let isKnown = true;
  const buyUpTo = (upgrade: number, level: number | null): void => {
    while (
      level !== null &&
      (account.upgradeLevels[upgrade] ?? level) < level
    ) {
      const cost = upgradeCost(upgrade, account, 0, costServerValue);
      if (cost === null) {
        isKnown = false;
        return;
      }
      spent += cost;
      account = withLevels(account, upgrade, 1);
    }
  };
  for (const { before, bought, after } of cycles) {
    before.levels.forEach((level, upgrade) => buyUpTo(upgrade, level));
    for (const { upgrade, level } of bought) {
      buyUpTo(upgrade, level);
    }
    after.levels.forEach((level, upgrade) => buyUpTo(upgrade, level));
  }
  return isKnown ? { spent, account } : null;
};

const strengthGain = (
  cycles: readonly MineheadCycleSummary[],
  { untouched, measured, games = GAIN_GAMES }: GainInput
): StrengthGain | { unknown: StrengthGap } => {
  const last = cycles.findLast(({ after }) => after.levels.length > 0)?.after;
  if (untouched === null) {
    return { unknown: "nothingBought" };
  }
  if (measured === null) {
    return { unknown: "measured" };
  }
  if (
    last === undefined ||
    last.levels.includes(null) ||
    untouched.upgradeLevels.length !== last.levels.length ||
    untouched.upgradeLevels.includes(null)
  ) {
    return { unknown: "levels" };
  }
  if (last.opponent === null) {
    return { unknown: "opponent" };
  }
  // The Minehead Doublers come from outside, so today's help every side
  const accountWith = (levels: Levels): MineheadAccount => ({
    ...measured.account,
    upgradeLevels: [...levels],
  });
  const outside = outsideOf(
    cycles,
    measured.account,
    nextOpponent(last.opponent)
  );
  if (outside === null) {
    return { unknown: "outside" };
  }
  const meter = createStrengthMeter({ games, search: "full" });
  const strength = (account: MineheadAccount): number | null => {
    const kit = gameKit(account, outside);
    const baseDamage = baseDamageWith(
      measured.baseDamage,
      measured.account,
      account
    );
    return kit === null || baseDamage === null
      ? null
      : meter(kit).strength * baseDamage;
  };
  const costServerValue = measured.serverCost ?? undefined;
  const start = accountWith(untouched.upgradeLevels);
  const spent = spentOn(start, cycles, costServerValue);
  if (spent?.spent === 0) {
    return { unknown: "nothingBought" };
  }
  const byGuide =
    spent === null || last.researchLevel == null
      ? null
      : buyByTheGuide(start, {
          mineCurrency: spent.spent,
          discount: 0,
          researchLevel: last.researchLevel,
          costServerValue,
        });
  const now = strength(accountWith(last.levels));
  const before = strength(start);
  return now === null || before === null
    ? { unknown: "measured" }
    : {
        now,
        untouched: before,
        guide: byGuide && strength(byGuide),
        kept: last.strength,
      };
};

// ── The games ───────────────────────────────────────────────────────────────

export type GamesFit = {
  /** Won or lost, with a chance at START. */
  judged: number;
  wins: number;
  expectedWins: number;
  /** How often so few wins or fewer come up by the model, 0 to 1. */
  winsLikely: number;
  /** The HP taken, in whole Opponents. */
  hpTaken: number;
  hpExpected: number;
  /** Standard deviations above what was expected, or below it. null when the
   *  model leaves no room for either. */
  hpOff: number | null;
};

/** The share of the HP a game took. */
const takenIn = ({ result, hp, turns }: PlayedGame): number => {
  if (result === "won") {
    return 1;
  }
  let left = hp;
  for (const turn of turns) {
    if (turn.hp !== null) {
      left = turn.hp;
    } else if (turn.end === "attack") {
      left -= turn.fell ?? turn.hit?.shown ?? turn.hit?.worked ?? 0;
    }
  }
  return Math.min(1, Math.max(0, 1 - left / hp));
};

/** How likely so many wins or fewer are, by the chance of each game. */
const chanceOfAtMost = (wins: number, chances: readonly number[]): number => {
  let odds = [1];
  for (const chance of chances) {
    odds = [...odds, 0].map(
      (of, n) => of * (1 - chance) + (n > 0 ? odds[n - 1]! * chance : 0)
    );
  }
  return odds.slice(0, wins + 1).reduce((sum, of) => sum + of, 0);
};

const fitOf = (games: readonly PlayedGame[]): GamesFit => {
  const judged = games.flatMap((game) =>
    (game.result === "won" || game.result === "lost") &&
    game.chance !== null &&
    game.expected !== null
      ? [{ game, chance: game.chance, expected: game.expected }]
      : []
  );
  const sum = (of: (one: (typeof judged)[number]) => number): number =>
    judged.reduce((all, one) => all + of(one), 0);
  const wins = sum(({ game }) => Number(game.result === "won"));
  const hpTaken = sum(({ game }) => takenIn(game));
  const hpExpected = sum(({ expected }) => expected.mean);
  const spread = Math.sqrt(sum(({ expected }) => expected.spread ** 2));
  return {
    judged: judged.length,
    wins,
    expectedWins: sum(({ chance }) => chance),
    winsLikely: chanceOfAtMost(
      wins,
      judged.map(({ chance }) => Math.min(SUREST, chance))
    ),
    hpTaken,
    hpExpected,
    hpOff: spread === 0 ? null : (hpTaken - hpExpected) / spread,
  };
};

// ── The daily tries ─────────────────────────────────────────────────────────

export type LostTries = {
  tries: number;
  /** When it was seen. */
  at: number;
  /** Whether Minehead Auto had to play them: "off" when a Minehead Cycle was
   *  done and left them, so its playing was switched off, "away" when it was
   *  stopped or the game froze. */
  why: "failure" | "off" | "away";
};

/**
 * The daily tries that a reset took. It has passed when there are more tries
 * than were left, or by its time; but that is by the game's clock, which can be
 * behind, so fewer tries than a whole day's that are still there were not taken.
 * A day without any Minehead Cycle does not show here.
 */
const lostTries = (cycles: readonly MineheadCycleSummary[]): LostTries[] => {
  const aDay = Math.max(
    0,
    ...cycles.flatMap(({ before, after }) => [
      before.triesLeft ?? 0,
      after.triesLeft ?? 0,
    ])
  );
  return cycles.slice(1).flatMap(({ start, before }, i) => {
    const { after, reset, ended } = cycles[i]!;
    const left = after.triesLeft ?? 0;
    const now = before.triesLeft;
    const isReset =
      (now !== null && now > left) ||
      (reset != null && start >= reset && !(now === left && left < aDay));
    return left === 0 || !isReset
      ? []
      : [
          {
            tries: left,
            at: start,
            why:
              ended === "done"
                ? "off"
                : ended === "stopped" || ended === "frozen"
                  ? "away"
                  : "failure",
          },
        ];
  });
};

// ── Days without a Minehead Cycle ───────────────────────────────────────────

/** The start of a day where the player is, and of those after it. */
const dayOf = (at: number, later = 0): number => {
  const date = new Date(at);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + later
  ).getTime();
};

/** The whole days between the first Minehead Cycle and the last with none. */
const idleDaysOf = (cycles: readonly MineheadCycleSummary[]): number[] => {
  const withCycle = new Set(cycles.map(({ start }) => dayOf(start)));
  const [first, last] = [Math.min(...withCycle), Math.max(...withCycle)];
  const days: number[] = [];
  for (let i = 1; dayOf(first, i) < last; i++) {
    const day = dayOf(first, i);
    if (!withCycle.has(day)) {
      days.push(day);
    }
  }
  return days;
};

// ── The verdicts ────────────────────────────────────────────────────────────

export type Reason =
  /** Not that far yet: `left` is in games or in days. */
  | { kind: "tooEarly"; left: number }
  | { kind: "wasOff"; days: number }
  | { kind: "fits" }
  | { kind: "fewWins" }
  | { kind: "littleHp" }
  /** Strength comes from the model, so without it nothing is claimed. */
  | { kind: "modelFailed" }
  | { kind: "strengthUnknown"; gap: StrengthGap | "guide" }
  | { kind: "aboveGuide" | "notAboveGuide"; times: number }
  | { kind: "noTryLost" }
  | { kind: "triesLost"; tries: number }
  | { kind: "notPlaying"; tries: number };

export type Verdict = {
  of: "model" | "buying" | "playing";
  result: "passed" | "failed" | "not proven";
  why: Reason[];
};

type Decision = Omit<Verdict, "of">;

const notProven = (...why: Reason[]): Decision => ({
  result: "not proven",
  why,
});

const judgeModel = ({
  judged,
  winsLikely,
  hpOff,
  ...fit
}: GamesFit): Decision => {
  if (judged < VERDICT_GAMES) {
    return notProven({ kind: "tooEarly", left: VERDICT_GAMES - judged });
  }
  const isHpLittle =
    hpOff === null ? fit.hpTaken < fit.hpExpected - 1e-9 : hpOff < -MOST_BELOW;
  const why: Reason[] = [
    ...(winsLikely < LEAST_LIKELY ? [{ kind: "fewWins" } as const] : []),
    ...(isHpLittle ? [{ kind: "littleHp" } as const] : []),
  ];
  return why.length > 0
    ? { result: "failed", why }
    : { result: "passed", why: [{ kind: "fits" }] };
};

const judgeBuying = (
  strength: StrengthGain | { unknown: StrengthGap },
  model: Decision
): Decision => {
  if (model.result === "failed") {
    return notProven({ kind: "modelFailed" });
  }
  if ("unknown" in strength) {
    return notProven({ kind: "strengthUnknown", gap: strength.unknown });
  }
  if (strength.guide === null) {
    return notProven({ kind: "strengthUnknown", gap: "guide" });
  }
  const times = strength.now / strength.guide;
  return times > 1
    ? { result: "passed", why: [{ kind: "aboveGuide", times }] }
    : { result: "failed", why: [{ kind: "notAboveGuide", times }] };
};

const judgePlaying = (lost: readonly LostTries[]): Decision => {
  const triesOf = (why: LostTries["why"]): number =>
    lost.reduce((sum, one) => sum + (one.why === why ? one.tries : 0), 0);
  const failures = triesOf("failure");
  const others = triesOf("off") + triesOf("away");
  if (failures > 0) {
    return { result: "failed", why: [{ kind: "triesLost", tries: failures }] };
  }
  return others > 0
    ? notProven({ kind: "notPlaying", tries: others })
    : { result: "passed", why: [{ kind: "noTryLost" }] };
};

// ── All of it ───────────────────────────────────────────────────────────────

export type MineheadGain = {
  from: number;
  to: number;
  cycles: { all: number; notDone: number };
  strength: StrengthGain | { unknown: StrengthGap };
  bought: { levels: number; mineCurrency: number };
  /** Beaten at the first Minehead Cycle and at the last, by whomever. */
  opponents: { before: number | null; after: number | null };
  games: {
    /** Each took a daily try. */
    started: number;
    won: number;
    lost: number;
    /** Broken off, or it could not be told how it ended. */
    other: number;
    /** Of the player or of an earlier Run, played to the end. */
    takenOver: number;
  };
  fit: GamesFit;
  lost: LostTries[];
  idleDays: number[];
  verdicts: Verdict[];
};

/** null without a Minehead Cycle. */
export const mineheadGain = (input: GainInput): MineheadGain | null => {
  const cycles = input.cycles.toSorted((a, b) => a.start - b.start);
  const [first] = cycles;
  const last = cycles.at(-1);
  if (first === undefined || last === undefined) {
    return null;
  }
  const from = first.start;
  const to = last.end;
  const games = cycles.flatMap((cycle) => cycle.games);
  const bought = cycles.flatMap((cycle) => cycle.bought);
  const countGames = (is: (game: PlayedGame) => boolean): number =>
    games.filter(is).length;
  const strength = strengthGain(cycles, input);
  const fit = fitOf(games);
  const lost = lostTries(cycles);
  const idleDays = idleDaysOf(cycles);

  const model = judgeModel(fit);
  /** By the last 30 days, once there are as many. */
  const after30Days = (decide: () => Decision): Decision => {
    const left = VERDICT_DAYS - (to - from) / DAY_MS;
    const idle = idleDays.filter((day) => day >= to - VERDICT_DAYS * DAY_MS);
    return left > 0
      ? notProven({ kind: "tooEarly", left })
      : idle.length > MOST_IDLE_DAYS
        ? notProven({ kind: "wasOff", days: idle.length })
        : decide();
  };
  return {
    from,
    to,
    cycles: {
      all: cycles.length,
      notDone: cycles.filter(
        ({ ended }) => ended !== "done" && ended !== "timeUp"
      ).length,
    },
    strength,
    bought: {
      levels: bought.length,
      mineCurrency: bought.reduce((sum, { cost }) => sum + cost, 0),
    },
    opponents: {
      before:
        cycles.find(({ before }) => before.opponent !== null)?.before
          .opponent ?? null,
      after:
        cycles.findLast(({ after }) => after.opponent !== null)?.after
          .opponent ?? null,
    },
    games: {
      started: countGames(({ takenOver }) => !takenOver),
      won: countGames(({ result }) => result === "won"),
      lost: countGames(({ result }) => result === "lost"),
      other: countGames(
        ({ result }) => result === "stands" || result === "unknown"
      ),
      takenOver: countGames(({ takenOver }) => takenOver),
    },
    fit,
    lost,
    idleDays,
    verdicts: [
      { of: "model", ...model },
      { of: "buying", ...after30Days(() => judgeBuying(strength, model)) },
      {
        of: "playing",
        ...after30Days(() =>
          judgePlaying(
            lost.filter(({ at }) => at >= to - VERDICT_DAYS * DAY_MS)
          )
        ),
      },
    ],
  };
};
