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

/** A number that is at least this; the sources in `missing` can raise it. */
export type AtLeastOf = { atLeast: number; missing: string[] };

/** A level paid in progress. */
export type ProgressLevel = { level: number | null; progress: number | null };

export type SavedCauldron = {
  /** Brewing progress that waits to be spent. */
  progress: number | null;
  speed: ProgressLevel;
  luck: ProgressLevel;
  cost: ProgressLevel;
  extra: ProgressLevel;
  /** Of the Bubbles the game has. */
  bubblesFound: number | null;
  /** How many characters can work at it. */
  places: number | null;
};

export type SavedLiquid = {
  amount: number;
  cap: AtLeastOf;
  /** An hour. */
  rate: AtLeastOf;
  places: number | null;
  capLevel: ProgressLevel;
  rateLevel: ProgressLevel;
};

/** A Pay 2 Win level and the highest it goes. "locked" until its liquid is
 *  open. */
export type PaidLevel = {
  level: number | "locked" | null;
  highest: number | null;
};

export type PayToWin = {
  cauldrons: { speed: PaidLevel; newBubble: PaidLevel; boostReq: PaidLevel }[];
  liquids: { regen: PaidLevel; capacity: PaidLevel }[];
  vials: { attempts: PaidLevel; rng: PaidLevel };
  player: { speed: PaidLevel; exp: PaidLevel };
};

export type SavedSigil = {
  /** Towards the next tier, and past it while that tier is not opened. */
  charge: number | null;
  /** -1 is not found yet, then 0 to 4. */
  tier: number | null;
  /** Whether each tier can be reached, from tier 0. */
  opened: (boolean | null)[];
};

/** The one place where a character works in Alchemy. */
export type AlchemyPost =
  | { at: "cauldron"; cauldron: number }
  | { at: "liquid"; liquid: number }
  | { at: "sigil"; sigil: number }
  | "none";

export type AlchemyWorker = {
  character: number;
  /** Its Alchemy level. */
  level: number | null;
  post: AlchemyPost | null;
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
  /** By the game's order: Power, Quicc, High-IQ, Kazam. */
  cauldrons: SavedCauldron[];
  /** The four liquids. "locked" for one the account does not have yet. */
  liquids: (SavedLiquid | "locked" | null)[];
  payToWin: PayToWin;
  /** One for each of `SIGILS`. */
  sigils: SavedSigil[];
  /** The charge one character gives its Sigil an hour. */
  sigilRate: AtLeastOf;
  /** Whether lab bonus 12 is on, without which no Sigil charges. The Save can
   *  prove it, never that it is off. */
  sigilsCharge: true | null;
  sigilSkips: number | null;
  workers: AlchemyWorker[];
  vialAttemptsLeft: number | null;
  /** Of the character played last, who pays Pay 2 Win. */
  coins: number | null;
  /** Level of the Equinox upgrade that turns liquid over its cap into progress
   *  of its Cap or Rate level. */
  overflowLevel: number | null;
  /** What the storage chest holds over all its slots, by the game's own item
   *  name, and the items a feature keeps in a field of its own (`Bits`,
   *  `SailTr…`, `W6item…`, `W7item…`). An item the chest does not hold is not
   *  here. */
  storage: Readonly<Record<string, number | null>> | null;
  /** Items with 10 million or more in one slot that the game has not counted
   *  yet: it does so when the player opens the storage. */
  uncountedStacks: string[] | null;
  /** Of Refinery salts 1 to 6, what the dearest next Building level takes. */
  buildingSalts: (number | null)[];
};
