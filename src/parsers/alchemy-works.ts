import { BUBBLES } from "@/shared/alchemy/bubbles";
import { bonusValue } from "@/shared/alchemy/formulas";
import {
  PEA_POD,
  PECULIAR_VIAL,
  SIGILS,
  sigilValue,
} from "@/shared/alchemy/sigils";
import {
  type AlchemyData,
  type AlchemyPost,
  type AlchemyWorker,
  type AtLeastOf,
  CAULDRON_ORDER,
  type PaidLevel,
  type PayToWin,
  type ProgressLevel,
  type SavedCauldron,
  type SavedLiquid,
  type SavedSigil,
} from "@/types/alchemy";
import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import {
  arcadeBonus,
  at,
  isAchieved,
  LAB_LIQUIDS,
  LAB_SIGILS,
  labBonusOn,
  paletteBonus,
  range,
} from "./alchemy-sources";
import { activeCharacterIndex, characterIndexes } from "./characters";
import { readArray, readNumber } from "./save-values";
import { computeUniqueSushi, rogBonusQTY } from "./sushi-station-formulas";

/** Places in `OptLacc` and `GemItemsPurchased`. */
const IVORY = 32;
const DRAGONIC = 123;
const SIGIL_SKIPS = 409;
const BLEACH = 106;
const SUPERCHARGE = 110;

const ALCHEMY_SKILL = 5;

type FromBubblesAndVials = {
  bubbleLevels: AlchemyData["bubbleLevels"];
  /** By the game's name of the bonus. */
  vialAtLeast: (effect: string) => number | null;
  /** What Da Daily Drip gives by itself. */
  liquidCapBubble: number | null;
};

type Works = Pick<
  AlchemyData,
  | "cauldrons"
  | "liquids"
  | "payToWin"
  | "sigils"
  | "sigilRate"
  | "sigilsCharge"
  | "sigilSkips"
  | "workers"
  | "vialAttemptsLeft"
  | "coins"
  | "overflowLevel"
>;

/** What runs in Alchemy by itself, and who works where.
 *  @see docs/game-data/alchemy.md#cauldrons */
export const readWorks = (
  root: IdleonRawData,
  companion: CompanionRawData | null,
  from: FromBubblesAndVials
): Works => {
  const workers = readWorkers(root);
  const levels = workers.map(({ level }) => level);
  const bestLevel = sumOrMax(levels, (known) => Math.max(...known));
  const payToWin = readPayToWin(root, bestLevel);
  const sigils = readSigils(root);
  const active = activeCharacterIndex(root);

  return {
    cauldrons: CAULDRON_ORDER.map((_, i) =>
      readCauldron(root, from.bubbleLevels[i]!, i)
    ),
    liquids: range(4, (liquid) =>
      readLiquid(root, companion, {
        ...from,
        liquid,
        workers,
        bestLevel,
        payToWin,
        sigils,
      })
    ),
    payToWin,
    sigils,
    sigilRate: readSigilRate(root, companion, from, sigils),
    sigilsCharge: labBonusOn(root, LAB_SIGILS),
    sigilSkips: readNumber(at(root.OptLacc, SIGIL_SKIPS)),
    workers,
    vialAttemptsLeft: readNumber(at(root.CauldronP2W, 5, 0)),
    coins: active === null ? null : readNumber(root[`Money_${active}`]),
    overflowLevel: readNumber(at(root.Dream, 5)),
  };
};

const sumOrMax = (
  numbers: (number | null)[],
  of: (known: number[]) => number
): number | null =>
  numbers.length > 0 && numbers.every((one) => one !== null)
    ? of(numbers)
    : null;

/** A sum of what is known, with the names of the rest. */
const tally = () => {
  const missing: string[] = [];
  return {
    missing,
    /** A bonus, or 0 with its name noted. */
    take: (name: string, value: number | null): number => {
      if (value === null) {
        missing.push(name);
      }
      return value ?? 0;
    },
  };
};

// ── Cauldrons ───────────────────────────────────────────────────────────────

/** Upgrade `u` of place `c`: cauldrons are 0 to 3, liquids 4 to 7. */
const progressLevel = (
  root: IdleonRawData,
  c: number,
  u: number
): ProgressLevel => ({
  level: readNumber(at(root.CauldUpgLVs, 4 * c + u)),
  progress: readNumber(at(root.CauldUpgXPs, 4 * c + u)),
});

const readCauldron = (
  root: IdleonRawData,
  levels: (number | null)[],
  cauldron: number
): SavedCauldron => {
  const real = BUBBLES.filter(
    (bubble) => bubble.cauldron === CAULDRON_ORDER[cauldron]
  );
  const ivory = readIvory(at(root.OptLacc, IVORY), cauldron);
  return {
    progress: readNumber(at(root.CauldronInfo, 5, cauldron)),
    speed: progressLevel(root, cauldron, 0),
    luck: progressLevel(root, cauldron, 1),
    cost: progressLevel(root, cauldron, 2),
    extra: progressLevel(root, cauldron, 3),
    bubblesFound: sumOrMax(
      levels.slice(0, real.length),
      (known) => known.filter((level) => level > 0).length
    ),
    places: ivory === null ? null : ivory ? 4 : 2,
  };
};

/** One character a cauldron, "1" for an Ivory one. A field never written is
 *  the number 0. */
const readIvory = (value: unknown, cauldron: number): boolean | null =>
  value === 0
    ? false
    : typeof value === "string" && value.length >= CAULDRON_ORDER.length
      ? value[cauldron] === "1"
      : null;

// ── Pay 2 Win ───────────────────────────────────────────────────────────────

const readPayToWin = (
  root: IdleonRawData,
  bestLevel: number | null
): PayToWin => {
  const paid = (
    group: number,
    place: number,
    highest: number | null
  ): PaidLevel => {
    const level = readNumber(at(root.CauldronP2W, group, place));
    return { level: level !== null && level < 0 ? "locked" : level, highest };
  };
  return {
    cauldrons: range(4, (c) => ({
      speed: paid(0, 3 * c, 150),
      newBubble: paid(0, 3 * c + 1, 125),
      boostReq: paid(0, 3 * c + 2, 100),
    })),
    liquids: range(4, (l) => ({
      regen: paid(1, 2 * l, 100),
      capacity: paid(1, 2 * l + 1, 80),
    })),
    vials: { attempts: paid(2, 0, 15), rng: paid(2, 1, 45) },
    player: { speed: paid(3, 0, bestLevel), exp: paid(3, 1, bestLevel) },
  };
};

/** The level as the game's bonuses count it: a locked one gives nothing. */
const paidLevel = ({ level }: PaidLevel): number | null =>
  level === "locked" ? 0 : level;

// ── Liquids ─────────────────────────────────────────────────────────────────

/** The best Alchemy level from which a liquid's Rate level and Pay 2 Win Regen
 *  count. The fourth liquid itself opens at 80. */
const RATE_COUNTS_FROM = [0, 20, 35, 120];

type LiquidSources = FromBubblesAndVials & {
  liquid: number;
  workers: AlchemyWorker[];
  bestLevel: number | null;
  payToWin: PayToWin;
  sigils: SavedSigil[];
};

const readLiquid = (
  root: IdleonRawData,
  companion: CompanionRawData | null,
  sources: LiquidSources
): SavedLiquid | "locked" | null => {
  const { liquid } = sources;
  const amount = readNumber(at(root.CauldronInfo, 6, liquid));
  if (amount === null || amount < 0) {
    return amount === null ? null : "locked";
  }
  const owned = (count: unknown): boolean | null => {
    const number = readNumber(count);
    return number === null ? null : number > liquid;
  };
  const bleach = owned(at(root.GemItemsPurchased, BLEACH));
  const dragonic = owned(at(root.OptLacc, DRAGONIC));
  const capLevel = progressLevel(root, 4 + liquid, 2);
  const rateLevel = progressLevel(root, 4 + liquid, 3);
  const extra = { bleach, dragonic, lab: labBonusOn(root, LAB_LIQUIDS) };
  return {
    amount,
    cap: liquidCap(root, companion, sources, { ...extra, level: capLevel }),
    rate: liquidRate(root, sources, { ...extra, level: rateLevel }),
    places: bleach === null ? null : bleach ? 3 : 2,
    capLevel,
    rateLevel,
  };
};

type LiquidExtra = {
  bleach: boolean | null;
  dragonic: boolean | null;
  lab: true | null;
  level: ProgressLevel;
};

const flag = (value: boolean | null): number | null =>
  value === null ? null : Number(value);

const liquidCap = (
  root: IdleonRawData,
  companion: CompanionRawData | null,
  { liquid, workers, vialAtLeast, liquidCapBubble, payToWin }: LiquidSources,
  { bleach, dragonic, lab, level }: LiquidExtra
): AtLeastOf => {
  const { missing, take } = tally();
  const hasBleach = take("bleach", flag(bleach)) > 0;
  const hasDragonic = take("dragonic", flag(dragonic)) > 0;
  const tank = hasDragonic ? (hasBleach ? 2 : 1) : hasBleach ? 0.5 : 0;
  const totalLevel = sumOrMax(
    workers.map((one) => one.level),
    (known) => known.reduce((sum, one) => sum + one, 0)
  );
  const inner =
    10 +
    take("capLevel", level.level) +
    // The fourth liquid has no such Vial.
    (liquid < 3 ? take("vial", vialAtLeast(`Liquid${liquid + 1}Cap`)) : 0) +
    take("payToWin", paidLevel(payToWin.liquids[liquid]!.capacity)) +
    take(
      "daDailyDrip",
      liquidCapBubble === null || totalLevel === null
        ? null
        : liquidCapBubble * (totalLevel / 25) ** 0.3
    ) +
    Math.ceil(
      take(
        "arcade",
        arcadeBonus(root, companion, 7, { curve: "decay", x1: 25, x2: 100 })
      )
    );
  // Read nowhere yet: they only make it more.
  missing.push("stamps", "meals", "riftSkill", "saltLick");
  return {
    atLeast: (1 + tank) * (1 + 4 * take("lab", lab && 1)) * inner,
    missing,
  };
};

const liquidRate = (
  root: IdleonRawData,
  { liquid, workers, vialAtLeast, bestLevel, payToWin, sigils }: LiquidSources,
  { bleach, dragonic, lab, level }: LiquidExtra
): AtLeastOf => {
  const { missing, take } = tally();
  const hasBleach = take("bleach", flag(bleach)) > 0;
  const hasDragonic = take("dragonic", flag(dragonic)) > 0;
  const base = hasBleach ? (hasDragonic ? 1.95 : 1.5) : 1;
  const from = RATE_COUNTS_FROM[liquid]!;
  const counts = from === 0 || take("alchemyLevel", bestLevel) >= from;
  const regen = paidLevel(payToWin.liquids[liquid]!.regen);
  const own =
    (counts
      ? 2 * take("rateLevel", level.level) +
        take(
          "payToWin",
          regen === null
            ? null
            : bonusValue({ curve: "decay", x1: 400, x2: 100 }, regen)
        )
      : 0) + take("vial", vialAtLeast("LiquidRegen"));
  // What a character adds turns on its Alchemy level only.
  const brewers = workers.map(({ post, level: skill }) =>
    post === null || (isAtLiquid(post, liquid) && skill === null)
      ? null
      : isAtLiquid(post, liquid)
        ? (2 * (skill! + 2)) ** 0.65
        : 0
  );
  const vault = readNumber(at(root.UpgVault, 38));
  const others =
    take(
      "workers",
      sumOrMax(brewers, (known) => known.reduce((sum, one) => sum + one, 0))
    ) +
    take("sigil", sigilAtLeast(sigils, PECULIAR_VIAL)) +
    take("vault", vault === null ? null : 5 * vault);
  // Lab bonus 6 slows the liquids down. The Save never proves it off.
  take("lab", lab && 1);
  missing.push("stamps", "saltLick", "vote");
  return {
    atLeast: base * (1 + own / 100) * (1 + others / 100) * 0.7,
    missing,
  };
};

const isAtLiquid = (post: AlchemyPost, liquid: number): boolean =>
  post !== "none" && post.at === "liquid" && post.liquid === liquid;

// ── Sigils ──────────────────────────────────────────────────────────────────

/** The game's letter for Emporium bonus 31 (`Number2Letter`). */
const EMPORIUM_31 = "E";
const ECLECTIC_SQUARE = 128;

const readSigils = (root: IdleonRawData): SavedSigil[] => {
  const letters = at(root.Ninja, 102, 9);
  const jade =
    typeof letters === "string" || typeof letters === "number"
      ? String(letters).includes(EMPORIUM_31)
      : null;
  const beaten = readNumber(at(root.Spelunk, 0, 6));
  const ethereal = beaten === null ? null : beaten >= 1;
  const square = readNumber(at(root.Research, 0, ECLECTIC_SQUARE));
  const eclectic =
    ethereal === false || square === 0
      ? false
      : ethereal === null || square === null
        ? null
        : square >= 1;
  const tiers = SIGILS.map((_, i) =>
    readNumber(at(root.CauldronP2W, 4, 2 * i + 1))
  );
  return tiers.map((tier, i) => {
    const before = i === 0 ? 0 : tiers[i - 1]!;
    return {
      charge: readNumber(at(root.CauldronP2W, 4, 2 * i)),
      tier,
      opened: [
        before === null ? null : before >= 0,
        true,
        jade,
        ethereal,
        eclectic,
      ],
    };
  });
};

const sigilAtLeast = (sigils: SavedSigil[], place: number): number | null => {
  const { tier } = sigils[place]!;
  return tier === null ? null : sigilValue(place, tier);
};

const readSigilRate = (
  root: IdleonRawData,
  companion: CompanionRawData | null,
  { vialAtLeast }: FromBubblesAndVials,
  sigils: SavedSigil[]
): AtLeastOf => {
  const { missing, take } = tally();
  const achieved = isAchieved(root, 112);
  const supercharge = readNumber(at(root.GemItemsPurchased, SUPERCHARGE));
  const legend = readNumber(at(root.Spelunk, 18, 31));
  const sushi = readArray(root.Sushi);
  const added =
    take("achievement", achieved === null ? null : achieved ? 20 : 0) +
    take("peaPod", sigilAtLeast(sigils, PEA_POD)) +
    take("supercharge", supercharge === null ? null : 20 * supercharge) +
    take("vial", vialAtLeast("SigSpd"));
  const factors = [
    take(
      "sushi",
      readArray(sushi?.[5]) ? rogBonusQTY(41, computeUniqueSushi(sushi)) : null
    ),
    take(
      "arcade",
      arcadeBonus(root, companion, 43, { curve: "add", x1: 1, x2: 0 })
    ),
    take("turtleVial", vialAtLeast("6turtle")),
    take("palette", paletteBonus(root, 20, 200)),
    take("legendTalent", legend === null ? null : 150 * legend),
  ];
  // Read nowhere yet: they only make it more.
  missing.push("stamps", "summoning", "vote", "artifact", "meritocracy");
  return {
    atLeast: factors.reduce(
      (rate, percent) => rate * (1 + percent / 100),
      1 + added / 100
    ),
    missing,
  };
};

// ── Who works where ─────────────────────────────────────────────────────────

const readWorkers = (root: IdleonRawData): AlchemyWorker[] =>
  characterIndexes(root).map((character) => ({
    character,
    level: readNumber(at(root[`Lv0_${character}`], ALCHEMY_SKILL)),
    post: readPost(readNumber(at(root.CauldronJobs1, character))),
  }));

/** 0 to 3 a cauldron, 4 to 7 a liquid, 100 and more a Sigil with the place in
 *  it behind the point. */
const readPost = (job: number | null): AlchemyPost | null => {
  if (job === null) {
    return null;
  }
  if (job < 0) {
    return "none";
  }
  if (job < 4) {
    return { at: "cauldron", cauldron: job };
  }
  if (job < 8) {
    return { at: "liquid", liquid: job - 4 };
  }
  const sigil = Math.floor(job) - 100;
  return sigil >= 0 && sigil < SIGILS.length ? { at: "sigil", sigil } : null;
};
