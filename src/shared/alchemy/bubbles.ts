/**
 * The Bubbles of the game: what each gives, and what it is paid with. The
 * order inside a cauldron is the game's own, so a place here is the place in
 * `CauldronInfo`. Items have the game's own names.
 * @see docs/game-data/alchemy.md#bubbles
 */
import {
  type BubbleRef,
  CAULDRON_FLAT_OFFSET,
  CAULDRON_ORDER,
  type Cauldron,
} from "@/types/alchemy";

/** How a bonus grows with its level (`x1`, `x2`); see `bonusValue`. */
export type Curve = "decay" | "decayMulti" | "addDecay" | "bigBase" | "add";

export type Bubble = BubbleRef & {
  curve: Curve;
  x1: number;
  x2: number;
  /** Works only while a character has it equipped, and never is a Prisma
   *  bubble. */
  active: boolean;
  /** Amounts at level 0. null for the one paid in liquids only. */
  material: { item: string; base: number } | null;
  /** `liquid` is 0 to 3, the place in the Save. */
  liquids: readonly { liquid: number; base: number }[];
};

type Row = Omit<Bubble, "cauldron" | "indexInCauldron" | "flatIndex">;

const LIQUIDS = ["Liquid1", "Liquid2", "Liquid3", "Liquid4"];

const bubble = (
  name: string,
  curve: Curve,
  x1: number,
  x2: number,
  item: string,
  base: number,
  /** 1 to 4, as the game names them. */
  liquid: number,
  liquidBase: number,
  active = false
): Row => {
  const paid = { liquid: liquid - 1, base: liquidBase };
  const first = LIQUIDS.indexOf(item);
  return {
    name,
    curve,
    x1,
    x2,
    active,
    material: first < 0 ? { item, base } : null,
    liquids: first < 0 ? [paid] : [{ liquid: first, base }, paid],
  };
};

const POWER: readonly Row[] = [
  bubble("Roid Ragin", "addDecay", 1, 0, "Copper", 1, 1, 2),
  bubble("Warriors Rule", "decayMulti", 2, 50, "Grasslands1", 3, 1, 2),
  bubble("Hearty Diggy", "decay", 50, 100, "JungleTree", 5, 1, 2),
  bubble("Wyoming Blood", "bigBase", 23.5, 1.5, "Bug1", 10, 1, 3, true),
  bubble("Reely Smart", "decay", 100, 80, "CraftMat6", 20, 1, 3),
  bubble("Big Meaty Claws", "addDecay", 4, 0, "DesertB2", 200, 1, 4),
  bubble("Sploosh Sploosh", "bigBase", 23.5, 1.5, "Fish2", 100, 1, 4, true),
  bubble("Stronk Tools", "decay", 65, 70, "Plat", 60, 1, 4),
  bubble("Fmj", "addDecay", 0.5, 0, "Bug4", 50, 1, 5),
  bubble("Bappity Boopity", "decay", 35, 100, "CraftMat8", 100, 1, 5),
  bubble("Brittley Spears", "decay", 40, 50, "Critter1", 10, 2, 3),
  bubble("Call Me Bob", "bigBase", 25, 2.5, "SnowA3", 120, 2, 3, true),
  bubble("Carpenter", "decay", 5, 50, "Refinery2", 3, 2, 4),
  bubble("Buff Boi Talent", "bigBase", 5, 1, "Critter4", 50, 2, 2),
  bubble("Orange Bargain", "decay", 40, 12, "Soul4", 30, 2, 3),
  bubble("Penny Of Strength", "decay", 18, 30, "Fish5", 200, 3, 3),
  bubble("Multorange", "decayMulti", 1.4, 30, "GalaxyA3", 250, 3, 3),
  bubble("Dream Of Ironfish", "decay", 12, 30, "CraftMat13", 200, 3, 4),
  bubble("Shimmeron", "decay", 80, 40, "CraftMat14", 300, 3, 4),
  bubble("Bite But Not Chew", "decay", 50, 40, "GalaxyC4", 200, 3, 5, true),
  bubble("Spear Powah", "decay", 40, 60, "Bits", 10_000, 3, 5),
  bubble("Slabi Orefish", "decay", 3, 60, "Soul6", 150, 3, 5),
  bubble("Gamer At Heart", "decay", 20, 60, "SailTr9", 100, 3, 6, true),
  bubble("Slabi Strength", "decay", 25, 60, "LavaB3b", 2, 3, 6),
  bubble("Power Trione", "decay", 23, 50, "SailTr20", 150, 3, 6),
  bubble("Farquad Force", "decay", 30, 60, "W6item1", 100, 3, 5),
  bubble("Endgame Eff I", "decay", 3, 60, "SpiA2b", 150, 3, 5),
  bubble("Tome Strength", "decay", 2.5, 60, "W6item8", 500, 4, 6),
  bubble("Essence Boost", "decay", 50, 60, "Tree13", 200, 4, 6),
  bubble("Crop Chapter", "decay", 12, 50, "W6item10", 1500, 4, 6),
  bubble("Double Pagey", "decay", 30, 130, "w7A1", 4000, 4, 7),
  bubble("Dmg Of The Sun", "decay", 4000, 300, "W7item0", 10, 4, 8),
  bubble("Bone Bubble", "decay", 200, 500, "Bug15", 1000, 4, 9),
  bubble("Royal Riches", "decay", 20, 40, "w7B2", 10_000, 4, 20),
];

const QUICC: readonly Row[] = [
  bubble("Swift Steppin", "addDecay", 1, 0, "DesertA1", 1, 1, 2),
  bubble("Archer Or Bust", "decayMulti", 2, 50, "Grasslands1", 3, 1, 2),
  bubble("Hammer Hammer", "bigBase", 23, 2, "Iron", 5, 1, 2, true),
  bubble("Lil Big Damage", "decay", 20, 100, "Fish1", 10, 1, 3),
  bubble("Anvilnomics", "decay", 40, 100, "ForestTree", 20, 1, 3),
  bubble("Quick Slap", "addDecay", 4, 0, "DesertB1", 90, 1, 4),
  bubble("Sanic Tools", "decay", 65, 70, "Jungle1", 130, 1, 4),
  bubble("Bug]", "bigBase", 23.5, 1.5, "Bug3", 70, 1, 4, true),
  bubble("Shaquracy", "addDecay", 1, 0, "Fish4", 65, 1, 5),
  bubble("Cheap Shot", "decay", 7, 100, "Bug5", 35, 1, 5),
  bubble("Bow Jack", "decay", 40, 50, "Soul1", 5, 2, 3),
  bubble("Call Me Ash", "bigBase", 25, 2, "SaharanFoal", 100, 2, 3, true),
  bubble("Cuz I Catch Em All", "decayMulti", 3, 100, "Soul3", 25, 2, 4),
  bubble("Fast Boi Talent", "bigBase", 5, 1, "Bug6", 120, 2, 2),
  bubble("Green Bargain", "decay", 40, 12, "Critter5", 200, 2, 3),
  bubble("Dollar Of Agility", "decay", 18, 30, "CraftMat11", 250, 3, 3),
  bubble("Premigreen", "decayMulti", 1.4, 30, "Critter8", 150, 3, 3),
  bubble("Fly In Mind", "decay", 12, 40, "Bug7", 350, 3, 4),
  bubble("Kill Per Kill", "decay", 70, 40, "Refinery4", 6, 3, 4, true),
  bubble("Afk Expexp", "decay", 40, 40, "Bug8", 300, 3, 5),
  bubble("Bow Power", "decay", 40, 60, "Bits", 10_000, 3, 5),
  bubble("Slabo Critterbug", "decay", 3, 60, "Tree9", 500, 3, 5),
  bubble("Sailor At Heart", "decay", 16, 60, "SailTr11", 100, 3, 6, true),
  bubble("Slabo Agility", "decay", 25, 60, "LavaB6", 250, 3, 6),
  bubble("Power Tritwo", "decay", 23, 50, "SailTr24", 150, 3, 6),
  bubble("Quickdraw Quiver", "decay", 40, 60, "W6item0", 25_000, 3, 5),
  bubble("Essence Boost", "decay", 50, 60, "Tree12", 500, 3, 5),
  bubble("Endgame Eff Ii", "decay", 3, 60, "W6item3", 150, 4, 6),
  bubble("Tome Agility", "decay", 2.5, 60, "Bug13", 750, 4, 6),
  bubble("Stealth Chapter", "decay", 10, 50, "W6item5", 250, 4, 6),
  bubble("Spapunkie", "decay", 400, 150, "w7A2", 4000, 4, 7),
  bubble("Dmg Of The Moon", "decay", 4000, 300, "Spelunking1", 100, 4, 8),
  bubble("Dust Bubble", "decay", 200, 500, "Soul8", 300, 4, 9),
];

const HIGH_IQ: readonly Row[] = [
  bubble("Stable Jenius", "addDecay", 1, 0, "OakTree", 1, 1, 2),
  bubble("Mage Is Best", "decayMulti", 2, 50, "Grasslands1", 3, 1, 2),
  bubble("Hocus Choppus", "decay", 50, 100, "CraftMat5", 5, 1, 2),
  bubble("Molto Loggo", "bigBase", 23.5, 1.5, "IronBar", 10, 1, 3, true),
  bubble("Noodubble", "decay", 100, 60, "CraftMat7", 20, 1, 3),
  bubble("Name I Guess", "addDecay", 4, 0, "Gold", 40, 1, 4),
  bubble("Le Brain Tools", "decay", 65, 70, "Bug3", 55, 1, 4),
  bubble("Cookin Roadkill", "decay", 120, 70, "ToiletTree", 75, 1, 4, true),
  bubble("Brewstachio", "decay", 50, 100, "DesertC1", 150, 1, 5),
  bubble("All For Kill", "decay", 40, 100, "StumpTree", 100, 1, 5),
  bubble("Matty Stafford", "decay", 40, 50, "Refinery1", 3, 2, 3),
  bubble("Call Me Pope", "decayMulti", 2.4, 70, "Critter2", 25, 2, 3, true),
  bubble("Gospel Leader", "decay", 60, 30, "Bug5", 150, 2, 4),
  bubble("Smart Boi Talent", "bigBase", 5, 1, "SnowC1", 150, 2, 2),
  bubble("Purple Bargain", "decay", 40, 12, "Soul1", 500, 2, 3),
  bubble("Nickel Of Wisdom", "decay", 18, 30, "AlienTree", 150, 3, 3),
  bubble("Severapurple", "decayMulti", 1.4, 30, "Void", 175, 3, 3),
  bubble("Tree Sleeper", "decay", 12, 40, "Soul5", 60, 3, 4),
  bubble("Hyperswift", "decay", 30, 30, "Fish7", 250, 3, 4),
  bubble("Matrix Evolved", "decay", 60, 40, "Tree8", 250, 3, 5, true),
  bubble("Wand Pawur", "decay", 40, 60, "Bits", 10_000, 3, 5),
  bubble("Slabe Logsoul", "decay", 3, 60, "Bug9", 250, 3, 5),
  bubble("Pious At Heart", "decay", 300, 100, "SailTr13", 15, 3, 6, true),
  bubble("Slabe Wisdom", "decay", 25, 60, "LavaC1", 200, 3, 6),
  bubble("Power Trithree", "decay", 23, 50, "SailTr28", 200, 3, 6),
  bubble("Smarter Spells", "decay", 25, 60, "W6item6", 500, 3, 5),
  bubble("Endgame Eff Iii", "decay", 3, 60, "W6item7", 950, 3, 5),
  bubble("Essence Boost", "decay", 50, 100, "Soul7", 250, 4, 6),
  bubble("Tome Wisdom", "decay", 2.5, 60, "W6item4", 150, 4, 6),
  bubble("Essence Chapter", "decay", 15, 50, "W6item0", 250_000, 4, 6),
  bubble("Deep Depth", "decay", 8, 200, "Prehistrium", 1000, 4, 7),
  bubble("Dmg Of The Soul", "decay", 4000, 300, "w7A4", 4000, 4, 8),
  bubble("Tachyon Bubble", "decay", 250, 500, "w7A8", 4000, 4, 9),
];

const KAZAM: readonly Row[] = [
  bubble("Lotto Skills", "addDecay", 1, 0, "CraftMat1", 1, 1, 2),
  bubble("Droppin Loads", "decay", 40, 70, "Fish1", 3, 1, 2),
  bubble("Startue Exp", "decay", 25, 60, "BirchTree", 5, 1, 2),
  bubble("Level Up Gift", "decay", 100, 30, "DesertA3", 10, 1, 2, true),
  bubble("Prowesessary", "decayMulti", 1.5, 60, "ToiletTree", 20, 1, 3),
  bubble("Stamp Tramp", "addDecay", 1, 0, "Bug2", 45, 1, 4),
  bubble("Undeveloped Costs", "decay", 40, 70, "Fish3", 65, 1, 6),
  bubble("Da Daily Drip", "decay", 30, 100, "CraftMat9", 125, 1, 8),
  bubble("Grind Time", "bigBase", 9.7, 0.3, "Liquid1", 50, 2, 25, true),
  bubble("Laaarrrryyyy", "decay", 120, 100, "Dementia", 50, 2, 4),
  bubble("Cogs For Hands", "addDecay", 4, 0, "SnowA2", 50, 2, 3),
  bubble("Sample It", "decay", 12, 40, "Soul2", 15, 2, 3),
  bubble("Big Game Hunter", "decay", 60, 30, "Critter3", 40, 2, 4, true),
  bubble("Ignore Overdues", "decay", 100, 60, "Tree7", 120, 2, 2),
  bubble("Yellow Bargain", "decay", 40, 12, "Critter6", 250, 2, 3),
  bubble("Mr Massacre", "decay", 90, 50, "Refinery3", 8, 3, 3, true),
  bubble("Egg Ink", "decay", 40, 40, "Spice0", 100, 3, 4),
  bubble("Diamond Chef", "decayMulti", 0.3, 13, "Spice6", 100, 3, 4),
  bubble("Card Champ", "decay", 100, 40, "Spice9", 100, 3, 5),
  bubble("Petting The Rift", "decay", 15, 50, "Critter10", 100, 3, 5),
  bubble("Boaty Bubble", "decay", 135, 70, "Bits", 5000, 3, 5),
  bubble("Big P", "decayMulti", 0.5, 60, "SailTr1", 50, 3, 5, true),
  bubble("Bit By Bit", "decay", 50, 70, "Tree10", 200, 3, 5),
  bubble("Gifts Abound", "decay", 40, 60, "Bug10", 200, 3, 6),
  bubble("Atom Split", "decay", 14, 40, "LavaC2", 250, 3, 6),
  bubble("Cropius Mapper", "decay", 5, 70, "SpiA5", 1000, 3, 5),
  bubble("Essence Boost", "decay", 50, 60, "Bug12", 1500, 3, 5),
  bubble("Hinge Buster", "decay", 100, 70, "W6item2", 120, 4, 5),
  bubble("Ninja Looter", "decayMulti", 0.3, 60, "W6item9", 1200, 4, 6, true),
  bubble("Lo Cost Mo Jade", "decay", 99, 40, "SpiD1", 2500, 4, 6),
  bubble("Faster Nrg", "decay", 20, 100, "Tree14", 1000, 4, 7),
  bubble("Kattle Da Goat", "decay", 40, 300, "W7item1", 10, 4, 8),
  bubble("Codfrey Rulz Ok", "decay", 5, 500, "W7item2", 20, 4, 9),
];

const ROWS: Record<Cauldron, readonly Row[]> = {
  power: POWER,
  quicc: QUICC,
  highIq: HIGH_IQ,
  kazam: KAZAM,
};

/** Every Bubble the game has. The last places of a cauldron, one of Power and
 *  two of the others, are fillers and are not here. */
export const BUBBLES: readonly Bubble[] = CAULDRON_ORDER.flatMap((cauldron) =>
  ROWS[cauldron].map((row, indexInCauldron) => ({
    ...row,
    cauldron,
    indexInCauldron,
    flatIndex: CAULDRON_FLAT_OFFSET[cauldron] + indexInCauldron,
  }))
);

const BY_FLAT_INDEX = new Map(BUBBLES.map((one) => [one.flatIndex, one]));

export const bubbleAt = (flatIndex: number): Bubble | null =>
  BY_FLAT_INDEX.get(flatIndex) ?? null;

/** Bubbles that change what other Bubbles cost or gain, by `flatIndex`. */
export const CLASS_BUBBLES = [1, 36, 71] as const;
/** Multorange, Premigreen and Severapurple. */
export const CAULDRON_BUBBLES = [16, 51, 86] as const;
/** The Bargain of each cauldron. */
export const BARGAINS = [14, 49, 84, 119] as const;
export const UNDEVELOPED_COSTS = 111;
export const DA_DAILY_DRIP = 112;
export const LAAARRRRYYYY = 114;

/** How many Bubbles each cauldron has. */
export const BUBBLES_IN_CAULDRON = CAULDRON_ORDER.map(
  (cauldron) => BUBBLES.filter((bubble) => bubble.cauldron === cauldron).length
);
