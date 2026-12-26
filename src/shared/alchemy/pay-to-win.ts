/**
 * Pay 2 Win, paid in coins: first what has a highest level of its own, the
 * cheapest next level first, then the two of the player.
 * @see docs/game-data/alchemy.md#pay-2-win
 */
import type { PaidLevel, PayToWin } from "@/types/alchemy";
import type { JobState } from "./job";

export type PayToWinUpgrade =
  | {
      group: "cauldron";
      cauldron: number;
      kind: "speed" | "newBubble" | "boostReq";
    }
  | { group: "liquid"; liquid: number; kind: "regen" | "capacity" }
  | { group: "vials"; kind: "attempts" | "rng" }
  | { group: "player"; kind: "speed" | "exp" };

type Price = (level: number) => number;

const curve =
  (base: number, growth: number, falls: number): Price =>
  (level) =>
    Math.round(base * (growth - (falls * level) / (100 + level)) ** level);

const PRICES = {
  cauldron: {
    speed: curve(2500, 1.15, 0.117),
    newBubble: curve(3200, 1.18, 0.145),
    boostReq: curve(3750, 1.2, 0.14),
  },
  liquid: {
    regen: curve(2500, 1.19, 0.135),
    capacity: curve(3500, 1.2, 0.13),
  },
  vials: {
    attempts: curve(10_000, 2, 0),
    rng: curve(5000, 1.25, 0),
  },
  player: {
    speed: curve(4000, 1.15, 0.1),
    exp: curve(6000, 1.15, 0.09),
  },
} as const;

/** The coins of the level after `level`. */
export const payToWinPrice = (
  upgrade: PayToWinUpgrade,
  level: number
): number => {
  const prices: Record<string, Price> = PRICES[upgrade.group];
  return prices[upgrade.kind]!(level);
};

const paidOf = (levels: PayToWin, upgrade: PayToWinUpgrade): PaidLevel => {
  switch (upgrade.group) {
    case "cauldron":
      return levels.cauldrons[upgrade.cauldron]![upgrade.kind];
    case "liquid":
      return levels.liquids[upgrade.liquid]![upgrade.kind];
    case "vials":
      return levels.vials[upgrade.kind];
    case "player":
      return levels.player[upgrade.kind];
    default:
      return upgrade satisfies never;
  }
};

/** The levels with one of them changed; "highest" is one that needs no more. */
export const withPaidLevel = (
  levels: PayToWin,
  upgrade: PayToWinUpgrade,
  level: number | "highest"
): PayToWin => {
  const changed = structuredClone(levels);
  const paid = paidOf(changed, upgrade);
  paid.level = level === "highest" ? paid.highest : level;
  return changed;
};

/** The best Alchemy level from which Regen of the fourth liquid does
 *  something. */
const FOURTH_REGEN_FROM = 120;

export type PayToWinInput = {
  levels: PayToWin;
  /** Whether each liquid is open; null when the Save does not say. */
  liquidsOpen: readonly (boolean | null)[];
  /** The best Alchemy level of the account. */
  bestLevel: number | null;
  /** What the character being played holds now. */
  coins: number | null;
  /** What it held at the first look of the Game day. */
  coinsAtFirstLook: number | null;
  spentToday: number;
  /** The most of a Game day, in percent of that first look. */
  coinShare: number;
};

export type PayToWinPlan = JobState<
  "allHighest" | "overDailyShare" | "coinsUnread" | "levelsUnread"
> & {
  buys: { upgrade: PayToWinUpgrade; from: number; to: number; coins: number }[];
  /** What the next level costs that is not bought; null when none is left. */
  nextPrice: number | null;
};

type Row = {
  upgrade: PayToWinUpgrade;
  from: number;
  to: number;
  highest: number;
};

/** null for one whose level cannot be read. */
const rowsOf = ({
  levels,
  liquidsOpen,
  bestLevel,
}: PayToWinInput): (Row | null)[] => {
  const row = (
    upgrade: PayToWinUpgrade,
    { level, highest }: PaidLevel
  ): Row | null => {
    // A new liquid's stand at -1 until the fourth tab is opened, and then at 0.
    const from = level === "locked" ? 0 : level;
    return from === null || highest === null
      ? null
      : { upgrade, from, to: from, highest };
  };
  const rows: (Row | null)[] = [];
  for (const [cauldron, paid] of levels.cauldrons.entries()) {
    for (const kind of ["speed", "newBubble", "boostReq"] as const) {
      rows.push(row({ group: "cauldron", cauldron, kind }, paid[kind]));
    }
  }
  for (const [liquid, paid] of levels.liquids.entries()) {
    if (liquidsOpen[liquid] === false) {
      continue;
    }
    const known = liquidsOpen[liquid] === true;
    const capacity = row(
      { group: "liquid", liquid, kind: "capacity" },
      paid.capacity
    );
    rows.push(known ? capacity : null);
    if (liquid < 3 || bestLevel === null || bestLevel >= FOURTH_REGEN_FROM) {
      const regen = row({ group: "liquid", liquid, kind: "regen" }, paid.regen);
      rows.push(known && (liquid < 3 || bestLevel !== null) ? regen : null);
    }
  }
  for (const kind of ["attempts", "rng"] as const) {
    rows.push(row({ group: "vials", kind }, levels.vials[kind]));
  }
  for (const kind of ["speed", "exp"] as const) {
    rows.push(row({ group: "player", kind }, levels.player[kind]));
  }
  return rows;
};

const cheapest = (
  rows: readonly Row[],
  player: boolean
): { row: Row; price: number } | null => {
  let best: { row: Row; price: number } | null = null;
  for (const row of rows) {
    if (row.to >= row.highest || (row.upgrade.group === "player") !== player) {
      continue;
    }
    const price = payToWinPrice(row.upgrade, row.to);
    if (best === null || price < best.price) {
      best = { row, price };
    }
  }
  return best;
};

export const planPayToWin = (input: PayToWinInput): PayToWinPlan => {
  const { coins, coinsAtFirstLook, spentToday, coinShare } = input;
  const all = rowsOf(input);
  const rows = all.filter((row) => row !== null);
  const next = () => cheapest(rows, false) ?? cheapest(rows, true);
  const spent = new Map<Row, number>();
  const answer = (
    state: PayToWinPlan["state"],
    because: PayToWinPlan["because"]
  ): PayToWinPlan => ({
    state,
    because,
    buys: [...spent].map(([{ upgrade, from, to }, paid]) => ({
      upgrade,
      from,
      to,
      coins: paid,
    })),
    nextPrice: next()?.price ?? null,
  });
  // The cheapest may be the one that cannot be read.
  if (rows.length < all.length) {
    return answer("unknown", "levelsUnread");
  }
  if (next() === null) {
    return answer("done", "allHighest");
  }
  if (coins === null || coinsAtFirstLook === null) {
    return answer("unknown", "coinsUnread");
  }
  let budget = Math.min(
    coins,
    (coinsAtFirstLook * coinShare) / 100 - spentToday
  );
  for (;;) {
    const found = next();
    if (found === null || found.price > budget) {
      return spent.size > 0
        ? answer("todo", null)
        : answer("nothingToDo", "overDailyShare");
    }
    budget -= found.price;
    found.row.to++;
    spent.set(found.row, (spent.get(found.row) ?? 0) + found.price);
  }
};
