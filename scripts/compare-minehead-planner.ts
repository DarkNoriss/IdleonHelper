/**
 * The Minehead planner against simpler ways, on paper (#548, #564): play
 * against one tile a Turn and the best fixed Play rule, buying against the
 * guide's order with the same Mine Currency. All of it is modelled, on the
 * Sample Save's account.
 *
 *   bun scripts/compare-minehead-planner.ts buy
 *   bun scripts/compare-minehead-planner.ts play <case 1-3> [games] [seed]
 *
 * The games are played on dealt grids, with other seeds than the planner's.
 * 4,000 games a case take many minutes.
 */
import { planBuys } from "../src/shared/minehead/buy-plan";
import { gameKit } from "../src/shared/minehead/game";
import { chanceToWin, choosePlayRule } from "../src/shared/minehead/play-rule";
import {
  baseDamageWith,
  depthCharges,
  isMaxed,
  type MineheadAccount,
  opponentHp,
  upgradeCost,
  upgradeResearchLevel,
  withLevels,
} from "../src/shared/minehead/rules";
import type { PlayRule } from "../src/shared/minehead/simulator";
import { createStrengthMeter } from "../src/shared/minehead/strength";
import { OPPONENTS, UPGRADE, UPGRADES } from "../src/shared/minehead/tables";
import { playOnGrids } from "../src/shared/minehead/testing/play-game";
import {
  SAMPLE,
  SAMPLE_BASE_DAMAGE,
  SAMPLE_BEATEN,
  SAMPLE_CUTS,
} from "../src/shared/minehead/testing/sample-account";
import { seeded } from "../src/shared/seeded";

/** The guide's order names no steps, so it is read as one level of each in turn
 *  (#541). What the currency cannot pay is passed over. */
const GUIDE = [
  UPGRADE.mineyFarmey1,
  UPGRADE.boomBlocker,
  UPGRADE.gridExpansion,
  UPGRADE.goldenTiles,
  UPGRADE.numbas,
  UPGRADE.bettahNumbahs,
  UPGRADE.tripleCrownHunter,
  UPGRADE.legalCheatingButton,
  UPGRADE.extraLives,
  UPGRADE.baseDamage2,
  UPGRADE.baseDamage1,
  UPGRADE.megaDamage1,
];

const byTheGuide = (order: readonly number[]): MineheadAccount => {
  let { account } = SAMPLE;
  let left = SAMPLE.mineCurrency!;
  for (let missed = 0, at = 0; missed < order.length; at++) {
    const upgrade = order[at % order.length]!;
    const cost = upgradeCost(upgrade, account, SAMPLE.discount)!;
    if (
      cost > left ||
      isMaxed(upgrade, account) !== false ||
      upgradeResearchLevel(upgrade) > SAMPLE.researchLevel!
    ) {
      missed++;
      continue;
    }
    left -= cost;
    account = withLevels(account, upgrade, 1);
    missed = 0;
  }
  return account;
};

const planned = () => {
  const start = performance.now();
  const plan = planBuys(SAMPLE)!;
  const account = plan.buys.reduce<MineheadAccount>(
    (at, { upgrade }) => withLevels(at, upgrade, 1),
    SAMPLE.account
  );
  const seconds = (performance.now() - start) / 1000;
  return { plan, account, seconds };
};

const bought = (account: MineheadAccount): string =>
  UPGRADES.flatMap(({ name }, i) => {
    const more = account.upgradeLevels[i]! - SAMPLE.account.upgradeLevels[i]!;
    return more > 0 ? [`${name} +${more}`] : [];
  }).join(", ");

const compareBuying = () => {
  const { plan, account, seconds } = planned();
  console.log(
    `planned in ${seconds.toFixed(1)} s, left ${plan.left.toFixed(0)}`
  );
  // Not the meter the plan was made with: every Play rule and 20,000 games
  const meter = createStrengthMeter({ games: 20_000, search: "full" });
  const strength = (at: MineheadAccount) =>
    meter(gameKit(at, SAMPLE.outside)!).strength *
    SAMPLE_BASE_DAMAGE *
    baseDamageWith(1, SAMPLE.account, at)!;
  const before = strength(SAMPLE.account);
  for (const [name, at] of [
    ["nothing bought", SAMPLE.account],
    ["the plan", account],
    ["the guide's order", byTheGuide(GUIDE)],
    [
      "the guide's order without Miney Farmey",
      byTheGuide(GUIDE.filter((i) => i !== UPGRADE.mineyFarmey1)),
    ],
  ] as const) {
    const now = strength(at);
    console.log(
      `${name}: Strength ${now.toFixed(0)}, x${(now / before).toFixed(2)}; ${bought(at)}`
    );
  }
};

const ONE_TILE: PlayRule = {
  attackAfter: 1,
  spendBlock: false,
  goldenFirst: false,
  button: "never",
};

const comparePlay = (which: number, games: number, seed: number) => {
  const cases = [
    { opponent: SAMPLE_BEATEN, buys: false },
    { opponent: SAMPLE_BEATEN, buys: true },
    { opponent: SAMPLE_BEATEN + 1, buys: true },
  ];
  const { opponent, buys } = cases[which - 1]!;
  const account = buys ? planned().account : SAMPLE.account;
  const kit = gameKit(account, {
    ...SAMPLE.outside,
    depthCharges: depthCharges(opponent, SAMPLE_CUTS),
  })!;
  const hp =
    opponentHp(opponent) /
    (SAMPLE_BASE_DAMAGE * baseDamageWith(1, SAMPLE.account, account)!);
  const fixed = chanceToWin(kit, hp);
  console.log(
    `${OPPONENTS[opponent]!.name}, ${buys ? "after the plan's buys" : "nothing bought"}: ` +
      `${hp.toFixed(0)} base damages, ${kit.depthCharges} Depth Charges; ` +
      `best fixed rule ${JSON.stringify(fixed.rule)}, simulated ${fixed.chance}`
  );
  const play = (
    name: string,
    count: number,
    ruleFor: Parameters<typeof playOnGrids>[2]
  ) => {
    let won = 0;
    let turns = 0;
    for (let n = 0; n < count; n++) {
      const game = playOnGrids(kit, hp, ruleFor, seeded(seed + n));
      won += game.won ? 1 : 0;
      turns += game.turns;
    }
    const share = won / count;
    const error = Math.sqrt((share * (1 - share)) / count);
    console.log(
      `${name}: ${won} of ${count}, ${(100 * share).toFixed(2)}% ` +
        `(standard error ${(100 * error).toFixed(2)}), ${(turns / count).toFixed(1)} Turns`
    );
    return turns;
  };
  play("one tile a Turn", 20_000, () => ONE_TILE);
  play("the best fixed rule", 20_000, () => fixed.rule);
  let total = 0;
  let worst = 0;
  let atStart = 0;
  const turns = play("chosen anew each Turn", games, (game) => {
    const from = performance.now();
    const rule = choosePlayRule(kit, game);
    const ms = performance.now() - from;
    total += ms;
    worst = Math.max(worst, ms);
    atStart += game.hp === hp && game.lives === kit.lives ? ms : 0;
    return rule;
  });
  console.log(
    `one choice: ${(total / turns).toFixed(1)} ms on average over all Turns, ` +
      `${(atStart / games).toFixed(1)} ms a game at START's state, longest ${worst.toFixed(0)} ms`
  );
};

const [what, which = "1", games = "4000", seed = "50000000"] =
  process.argv.slice(2);
if (what === "buy") {
  compareBuying();
} else if (what === "play") {
  comparePlay(Number(which), Number(games), Number(seed));
} else {
  console.error("compare-minehead-planner.ts buy | play <case 1-3> [games]");
  process.exitCode = 1;
}
