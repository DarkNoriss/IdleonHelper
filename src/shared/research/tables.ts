/**
 * The game's own tables behind Research, as its code has them.
 * @see docs/game-data/research.md
 */

export type ObservationInfo = {
  name: string;
  /** Research level a Lens on it needs. */
  level: number;
  /** The roll that finds it, or any higher one. */
  roll: number;
  /** The number of the map it is on. */
  map: number;
};

const observation = (
  name: string,
  level: number,
  roll: number,
  map: number
): ObservationInfo => ({ name, level, roll, map });

/** By Observation number. */
export const OBSERVATIONS: readonly ObservationInfo[] = [
  observation("Bored Tree", 1, 1, 14),
  observation("Shopping Oyseter", 3, 30, 300),
  observation("Bridge Plank", 5, 50, 51),
  observation("Carrot Patch", 6, 60, 24),
  observation("Salty Seawebs", 8, 70, 301),
  observation("Dogbone Tombstone", 10, 75, 27),
  observation("Ominous Signage", 11, 80, 19),
  observation("Canyon Pointerino", 13, 82, 59),
  observation("Corange Coral", 15, 85, 302),
  observation("Oasis Erosion", 17, 90, 73),
  observation("Barnacle Brothers", 20, 92, 304),
  observation("Green Shallowrock", 22, 93, 303),
  observation("Broken Spacerocks", 24, 93, 154),
  observation("Meenie Cactus", 27, 94, 69),
  observation("Coraltree Branch", 30, 95, 305),
  observation("Useless Anchor", 31, 95, 61),
  observation("Oboe Coral Trio", 34, 96, 308),
  observation("Spadespire", 37, 96, 70),
  observation("Seaswept Ruins", 40, 97, 307),
  observation("Tetrino Stones", 42, 97, 65),
  observation("Stalagtite", 45, 97, 118),
  observation("OG Secret Rock", 48, 98, 64),
  observation("Happy Piggy", 50, 98, 157),
  observation("Treeception", 52, 99, 18),
  observation("Keymaster", 55, 100, 12),
  observation("Space Drip", 57, 100, 159),
  observation("Coralcave Coral", 60, 100, 311),
  observation("Unblinking Eye", 63, 100, 163),
  observation("Monster Decoy", 66, 101, 315),
  observation("Standard Stump", 70, 101, 16),
  observation("Big Ol Reef", 72, 101, 309),
  observation("Oasis Palm", 74, 101, 53),
  observation("Stalagmite", 76, 102, 110),
  observation("Rope Lamp", 78, 102, 62),
  observation("Unremarkable Rock", 80, 102, 312),
  observation("Standard Mine", 82, 103, 316),
  observation("Ancient Chainrope", 84, 103, 11),
  observation("Birchtree Bitty", 87, 104, 17),
  observation("Unreachable Grate", 90, 104, 15),
  observation("Genuine Deadwood", 92, 104, 26),
  observation("Rifty Crystals", 94, 105, 166),
  observation("Pirate Flag", 97, 105, 316),
  observation("Happy Tree", 100, 105, 1),
];

export type ShapeInfo = {
  name: string;
  /** What it adds to the bonus of a Grid square it owns, in percent. */
  percent: number;
};

const shape = (name: string, percent: number): ShapeInfo => ({ name, percent });

/** By Grid shape number. */
export const SHAPES: readonly ShapeInfo[] = [
  shape("Purple Diamond", 25),
  shape("Blue Circle", 15),
  shape("Green Microsquare", 50),
  shape("Cyan Hexagon", 20),
  shape("Golden Rectangle", 20),
  shape("Orange Star", 35),
  shape("Maroon Triangle", 25),
  shape("White Moon", 30),
  shape("Pink Heart", 35),
  shape("Bat Symbol", 60),
];

export type SquareInfo = {
  name: string;
  maxLevel: number;
  /** Its bonus a level, before Grid shapes and the all-grid bonus. */
  base: number;
};

const square = (name: string, maxLevel: number, base: number): SquareInfo => ({
  name,
  maxLevel,
  base,
});

/** The Grid squares in use, by index, 20 a row from the top left. The game
 *  has no bonus on the others and never sells them. */
export const SQUARES: ReadonlyMap<number, SquareInfo> = new Map([
  [31, square("Smart Eye", 3, 5)],
  [47, square("Sticker-it To Em!", 2, 1)],
  [48, square("Materials Science", 4, 25)],
  [49, square("Polymer Refinery", 2, 5)],
  [50, square("Pts Every Ten", 1, 5)],
  [51, square("Sharp Eye", 4, 5)],
  [52, square("Holding Onto You", 3, 10)],
  [67, square("Stickery Crowns", 3, 25)],
  [68, square("Boony Crowns", 1, 1)],
  [69, square("Adequate Sized, Actually", 2, 50)],
  [70, square("Takin' Notes", 4, 12)],
  [71, square("Powered Down Research", 2, 1)],
  [72, square("Kaleidoscope", 4, 5)],
  [86, square("Equinox Nightmares", 3, 20)],
  [87, square("Gaming Zuperbits", 2, 200)],
  [88, square("Sticker Depot", 3, 50)],
  [89, square("Tiny Cogs", 4, 200)],
  [90, square("Observationalistic", 4, 1)],
  [91, square("Optical Monocle", 4, 1)],
  [92, square("Oracular Spectacular", 2, 25)],
  [93, square("Game Design 101", 3, 4)],
  [94, square("Game Design 102", 4, 1)],
  [105, square("Revival of the Undead Battalion", 1, 1)],
  [106, square("The Maw", 4, 25)],
  [107, square("Palettable Crowns", 1, 3)],
  [108, square("Rat King of Olde", 2, 25)],
  [109, square("Transcendent Artifacts", 1, 25)],
  [110, square("All Night Studying", 2, 50)],
  [111, square("Research AFK Gains", 2, 5)],
  [112, square("See 'Em All", 1, 5)],
  [125, square("Better Button", 3, 5)],
  [126, square("Insta Skips", 2, 3)],
  [127, square("Eclectoplasmaticism", 1, 1)],
  [128, square("Eclectic Sigils", 1, 10)],
  [129, square("Mr Minehead Linguistics", 4, 10)],
  [130, square("Legendary Yellow Fever", 3, 5)],
  [131, square("Legendary Red Fever", 3, 5)],
  [132, square("Legendary Brown Fever", 3, 5)],
  [146, square("Risky Strategy", 2, 10)],
  [147, square("Depth Charge Rematch!", 4, 25)],
  [148, square("More of that Minehead Money Pls", 4, 25)],
  [149, square("Glimbo Linguistics", 1, 15)],
  [150, square("Masterclass Research", 2, 10)],
  [151, square("Spelunking Research", 2, 25)],
  [152, square("Legendary Green Fever", 3, 5)],
  [164, square("Menagerie Missionary", 4, 8)],
  [165, square("Lil' Baby Menagerie", 4, 5)],
  [166, square("Minehead Copium", 4, 15)],
  [167, square("Minehead Damagio", 3, 15)],
  [168, square("Glimbo Insider Trading Secrets", 1, 1)],
  [169, square("Glimbo BOGO Offer", 2, 10)],
  [170, square("All Quick All Done", 3, 50)],
  [171, square("Day 'N' Nite", 4, 50)],
  [172, square("Well Dressed", 2, 25)],
  [173, square("Divine Design", 1, 25)],
  [185, square("Cellular Warfare", 4, 5)],
  [186, square("Daily Operating Procedure", 4, 2)],
  [187, square("Jelly Operator Linguistics", 4, 10)],
  [188, square("Shakin' It", 2, 1)],
  [189, square("Sushi Station Linguistics", 4, 25)],
  [190, square("Masterius Cookerius", 4, 75)],
  [191, square("Royal Rewards", 4, 10)],
  [210, square("Oresome Munchers", 4, 25)],
]);

/** The Grid squares that raise Research EXP while the game is open, straight
 *  away or through Insight (glossary: EXP square). ALL_GRID_SQUARE raises
 *  every one of them. */
export const EXP_SQUARES: readonly number[] = [
  31, 50, 51, 52, 68, 70, 72, 90, 91, 92, 93, 94, 110, 112, 125,
];

/** With King Doot it raises every Grid bonus, its own too. */
export const ALL_GRID_SQUARE = 173;
