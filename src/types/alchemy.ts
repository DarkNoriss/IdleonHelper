export type Selections = {
  power: string[];
  quicc: string[];
  highIq: string[];
  kazam: string[];
};

export type Cauldron = "power" | "quicc" | "highIq" | "kazam";

export const CAULDRON_ORDER: readonly Cauldron[] = [
  "power",
  "quicc",
  "highIq",
  "kazam",
] as const;

// IdleonToolbox layout: 35 bubbles per cauldron, indexed 0..139 across all
// cauldrons. Verified during impl against real CauldronInfo shape; update
// here if a cauldron has a different capacity.
export const BUBBLES_PER_CAULDRON = 35;
export const CAULDRON_FLAT_OFFSET: Record<Cauldron, number> = {
  power: 0,
  quicc: 35,
  highIq: 70,
  kazam: 105,
};

export type BubbleRef = {
  name: string;
  cauldron: Cauldron;
  indexInCauldron: number;
  flatIndex: number;
};

/** The least and the most a number can be by the Save; equal when known. */
export type Range = { least: number; most: number };

export type PrismaSource =
  | "tesseract"
  | "arcade"
  | "sushi"
  | "jellyOperator"
  | "trophy"
  | "palette"
  | "etherealSigils"
  | "exoticMarket"
  | "legendTalent"
  | "companion";

/** What the bonus of a Prisma bubble is multiplied by. */
export type PrismaMultiplier = {
  /** By the sources that can be read, so the least it can be. */
  value: number;
  /** The same as `value` when every source can be read. */
  most: number;
  /** Percent; null for a source the Save does not hold. */
  breakdown: Record<PrismaSource, number | null>;
  missing: PrismaSource[];
};

/** What makes Bubbles cheaper, in percent off but for the last two. The lists
 *  are by cauldron. */
export type BubbleDiscounts = {
  /** The Bargain Bubble, for the character played last: a class Bubble raises
   *  it for its own class only. */
  bargain: Range[];
  costBoost: Range[];
  barleyBrew: Range;
  undevelopedCosts: Range;
  /** Bargain Tags held. The next upgrade of any Bubble uses all of them. */
  tags: number | null;
  /** The achievement for a Smart Boi Talent at 50. */
  achievement: boolean | null;
};

/** Alchemy as the Save has it. What cannot be read is null: unknown, never 0
 *  and never "not found yet".
 *  @see docs/game-data/alchemy.md */
export type AlchemyData = {
  /** By cauldron and place, 35 each with the places the game has no Bubble for
   *  yet. 0 is a Bubble not found yet. */
  bubbleLevels: (number | null)[][];
  prismaFragments: number | null;
  prismaticBubbleFlatIndices: ReadonlySet<number> | null;
  prismaMultiplier: PrismaMultiplier;
  discounts: BubbleDiscounts;
  /** Bargain Tags bought since the daily reset; each makes the next dearer. */
  tagsBoughtToday: number | null;
  /** The percent Laaarrrryyyy gives, for `levelsOfUpgrade`. */
  extraLevels: Range;
  /** One for each of `VIALS`; 0 is a Vial not found yet. */
  vialLevels: (number | null)[];
  particles: number | null;
  /** Particle upgrades left today, and the atom that opens them. */
  particleUpgradesLeft: number | null;
  boron: number | null;
  /** The four liquids; "locked" for one the account does not have yet. */
  liquids: (number | "locked" | null)[];
  /** What lies in the storage chest, by the game's own item name, over all its
   *  slots. An item that is not in it is not here. */
  storage: Readonly<Record<string, number | null>> | null;
  /** Items with 10 million or more in one slot that the game has not counted
   *  yet: it does so when the player opens the storage. */
  uncountedStacks: string[] | null;
  /** Of Refinery salts 1 to 6, what the dearest next Building level takes. */
  buildingSalts: (number | null)[];
};
