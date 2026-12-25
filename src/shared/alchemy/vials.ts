/**
 * The Vials of the game, in its own order, which is the place in
 * `CauldronInfo[4]`. Items have the game's own names.
 * @see docs/game-data/alchemy.md#vials
 */
import type { Curve } from "./bubbles";

export type Vial = {
  vial: number;
  name: string;
  /** What finds it and what its levels are paid with. */
  item: string;
  /** 0 to 3, the place in the Save. */
  liquid: number;
  /** The game's own name of its bonus. */
  effect: string;
  curve: Curve;
  x1: number;
  x2: number;
  /** The percent at which one roll with its item finds it. */
  chance: number;
};

type Row = Omit<Vial, "vial" | "chance">;

const vial = (
  name: string,
  item: string,
  /** 1 to 4, as the game names them. */
  liquid: number,
  effect: string,
  x1: number,
  /** Only the two whose bonus nears a limit have one. */
  x2?: number
): Row => ({
  name,
  item,
  liquid: liquid - 1,
  effect,
  curve: x2 === undefined ? "add" : "decay",
  x1,
  x2: x2 ?? 0,
});

const ROWS: readonly Row[] = [
  vial("Copper Corona", "Copper", 1, "OrangeBrew", 3),
  vial("Sippy Splinters", "OakTree", 1, "GreenBrew", 3),
  vial("Mushroom Soup", "Grasslands1", 1, "YellowBrew", 3),
  vial("Spool Sprite", "CraftMat1", 1, "PurpleBrew", 3),
  vial("Barium Mixture", "CopperBar", 1, "Liquid1Cap", 3),
  vial("Dieter Drink", "Grasslands3", 1, "MonsterCash", 1),
  vial("Skinny 0 Cal", "Jungle2", 1, "StatueDouble", 2.5),
  vial("Thumb Pow", "CraftMat5", 1, "ClassEXPconvert", 1),
  vial("Jungle Juice", "JungleTree", 1, "LiquidRegen", 1),
  vial("Barley Brew", "IronBar", 1, "AlchBubbleCost", 1),
  vial("Anearful", "Forest1", 1, "CardDrop", 2),
  vial("Tea With Pea", "ToiletTree", 1, "Liquid2Cap", 3),
  vial("Gold Guzzle", "Gold", 1, "ShopSell", 1),
  vial("Ramificoction", "Forest3", 1, "Tab1Pts", 1),
  vial("Seawater", "Fish1", 1, "MultiKillPlay", 1),
  vial("Tail Time", "Sewers2", 1, "WeaponPOW", 0.5),
  vial("Fly In My Drink", "Bug1", 1, "baseACC", 3),
  vial("Mimicraught", "DesertA2", 1, "MonsterEXP", 1),
  vial("Blue Flav", "Plat", 1, "MatCostStamp", 30, 7),
  vial("Slug Slurp", "Fish2", 1, "BoxPoints", 2),
  vial("Pickle Jar", "BobJoePickle", 2, "Nothing", 50),
  vial("Fur Refresher", "SnowA1", 2, "Shiny1", 2),
  vial("Sippy Soul", "Soul1", 2, "Tab2Pts", 1),
  vial("Crab Juice", "Critter2", 2, "TDpts", 4),
  vial("Void Vial", "Void", 2, "MinEff", 1),
  vial("Red Malt", "Refinery1", 2, "RefSpd", 1),
  vial("Ew Gross Gross", "Bug5", 2, "CatchEff", 1),
  vial("The Spanish Sahara", "SaharanFoal", 2, "ChopEff", 1),
  vial("Poison Tincture", "Critter1A", 2, "TrapOvision", 3),
  vial("Etruscan Lager", "SnowB2", 2, "FishEff", 1),
  vial("Chonker Chug", "Soul2", 2, "TalBookSpd", 1),
  vial("Bubonic Burp", "Critter4", 3, "CogInv", 1),
  vial("Visible Ink", "SnowB3", 3, "ConsExp", 1),
  vial("Orange Malt", "Refinery2", 3, "Shiny2", 5),
  vial("Snow Slurry", "SnowB5", 3, "SampleSize", 0.5),
  vial("Slowergy Drink", "Soul4", 3, "Overkill", 1),
  vial("Sippy Cup", "SnowC1", 3, "CogSpd", 1),
  vial("Bunny Brew", "Critter7", 3, "Tab3Pts", 1),
  vial("40-40 Purity", "SnowC4", 3, "Liquid3Cap", 1),
  vial("Shaved Ice", "Refinery5", 3, "GiantMob", 1),
  vial("Goosey Glug", "Critter9", 3, "CritterBASED", 1),
  vial("Ball Pickle Jar", "BallJoePickle", 1, "arcadeBALLZ", 25),
  vial("Capachino", "GalaxyA1", 3, "BreedXP", 4),
  vial("Donut Drink", "GalaxyA3", 3, "NewPet", 5),
  vial("Long Island Tea", "Fish6", 3, "MealCook", 6),
  vial("Spook Pint", "Soul5", 3, "RecCook", 5),
  vial("Calcium Carbonate", "GalaxyB3", 3, "TDpts", 11),
  vial("Bloat Draft", "Critter10", 3, "LabXP", 3),
  vial("Choco Milkshake", "GalaxyB4", 3, "Kcosts", 50, 7),
  vial("Pearl Seltzer", "GalaxyC1b", 3, "AllStatPCT", 0.5),
  vial("Krakenade", "Fish8", 3, "WeaponPOW", 1),
  vial("Electrolyte", "GalaxyC4", 3, "PetDmg", 2),
  vial("Ash Agua", "LavaA1", 3, "Tab4Pts", 2),
  vial("Maple Syrup", "Tree9", 3, "DivXP", 2),
  vial("Hampter Drippy", "LavaA5b", 3, "SailXP", 2),
  vial("Dreadnog", "DreadloBar", 3, "MealCook", 2),
  vial("Dusted Drink", "Bug10", 3, "GameXP", 2),
  vial("Oj Jooce", "LavaB3", 3, "SailSpd", 2),
  vial("Oozie Ooblek", "Soul6", 3, "GameBits", 2),
  vial("Venison Malt", "LavaC2", 3, "MatCostStamp", 2),
  vial("Marble Mocha", "Marble", 3, "EqBar", 5),
  vial("Willow Sippy", "Tree11", 3, "SigSpd", 4),
  vial("Shinyfin Stew", "Fish13", 3, "Contspd", 7),
  vial("Dreamy Drink", "Bug11", 3, "ShrineSpd", 3.5),
  vial("Ricecakorade", "SpiA2", 4, "6FarmSpd", 2),
  vial("Ladybug Serum", "Bug12", 4, "6WhiteEss", 4),
  vial("Flavorgil", "Fish12", 4, "6FarmEvo", 7),
  vial("Greenleaf Tea", "SpiB1", 4, "6Untie", 1.5),
  vial("Firefly Grog", "Bug13", 4, "6CookSpd", 5),
  vial("Dabar Special", "GodshardBar", 4, "6SkillEff", 4),
  vial("Refreshment", "Soul7", 4, "6SneakEXP", 2),
  vial("Gibbed Drink", "SpiC2", 4, "6SummEXP", 3.5),
  vial("Ded Sap", "Tree13", 4, "6FarmEXP", 3.5),
  vial("Royale Cola", "SpiD3", 4, "6Jade", 3.5),
  vial("Turtle Tisane", "Critter11", 4, "6turtle", 4),
  vial("Chapter Chug", "Spelunking0", 4, "7dmg", 1),
  vial("Sippy Seaweed", "Tree14", 4, "7spelunkspd", 0.5),
  vial("Wriggle Water", "w7A3", 4, "7amber", 1),
  vial("Rocky Boba", "Prehistrium", 4, "7bits", 10),
  vial("Octosoda", "Soul8", 4, "7skillw7afk", 0.2),
  vial("Paper Pint", "Spelunking2", 4, "7masta", 1),
  vial("Scale On Ice", "w7A5", 4, "7corale", 0.1),
  vial("Trash Drank", "Bug15", 4, "7spelunkeff", 2),
  vial("Crabomayse", "w7A12", 4, "7classexp", 0.5),
  vial("Shipinabottle", "w7B12b", 4, "7drMulto", 0.1),
  vial("Canteen Read", "Spelunking5", 4, "7cookmastery", 0.2),
  vial("Spiked Drink", "w7B10", 4, "7lumiadd", 0.2),
];

/** Of the first Vials, by the game's list; every later one finds at 2%. */
const CHANCES = [
  100, 91, 81, 71, 61, 61, 41, 51, 41, 36, 31, 26, 18, 17, 14, 10, 14, 11, 8,
  12, 2, 26, 26, 21, 21, 16, 15, 14, 6, 13, 11, 10, 8, 6, 5, 4, 4, 3, 3,
];
const LATER_CHANCE = 2;

export const VIALS: readonly Vial[] = ROWS.map((row, index) => ({
  vial: index,
  ...row,
  chance: CHANCES[index] ?? LATER_CHANCE,
}));

export const BARLEY_BREW = 9;
/** The one the bonus for Vials at the highest level does not count. */
export const UNCOUNTED_FOR_MASTERY = 41;
