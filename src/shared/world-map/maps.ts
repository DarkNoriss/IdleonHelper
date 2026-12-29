/**
 * Every map of the game with a name, where it lies on the world map, and the
 * portals that lead to it, as the game's code has them (N.js, 2026-12-29).
 * @see docs/game-data/world-map.md
 */
import type { Point } from "../research/tables";

export type GameMap = {
  /** As the world map's title writes it. */
  name: string;
  /** The world map's tab it is on, 1 to 7. */
  world: number;
  /** Its point on the world map, on the Frame; null when it has none. */
  point: Point | null;
};

export const WORLDS = 7;
const MAPS_PER_WORLD = 50;
/** From the game's own numbers to the middle of the point on the Frame. */
const TO_FRAME: Point = { x: 15, y: 47 };

export const worldOf = (map: number): number =>
  Math.floor(map / MAPS_PER_WORLD) + 1;

/** A world's town: its first map. */
export const townOf = (world: number): number => (world - 1) * MAPS_PER_WORLD;

type Row = readonly [map: number, name: string, x?: number, y?: number];

/** `MapDispName` and `MapDetails[map][2]`; without numbers for a map off the
 *  world map. */
const ROWS: readonly Row[] = [
  [0, "Blunder Hills", 562, 167],
  [1, "Spore Meadows", 603, 190],
  [2, "Froggy Fields", 519, 211],
  [3, "Firespark Gulch", 381, 244],
  [6, "Tunnels Entrance", 393, 154],
  [7, "Freefall Caverns", 293, 165],
  [8, "Ploppy Sewers", 532, 142],
  [9, "The Office", 470, 130],
  [10, "The Ol' Straightaway", 345, 180],
  [11, "Echoing Egress", 356, 208],
  [12, "Slip Slidy Ledges", 254, 223],
  [13, "The Base Of The Bark", 754, 204],
  [14, "Valley Of The Beans", 637, 220],
  [15, "Rats Nest", 501, 136],
  [16, "Jungle Perimeter", 707, 236],
  [17, "Birch Enclave", 672, 170],
  [18, "Hollowed Trunk", 765, 169],
  [19, "Winding Willows", 755, 256],
  [24, "Vegetable Patch", 670, 269],
  [25, "Astronomer Passageway", 354, 258],
  [26, "Forest Outskirts", 627, 299],
  [27, "Encroaching Forest Villas", 545, 333],
  [28, "Tucked Away", 530, 379],
  [29, "End Of The Road"],
  [30, "The Roots", 793, 227],
  [31, "Where the Branches End", 793, 130],
  [32, "Motherlode Pit", 318, 231],
  [33, "Dwarven Upper Village", 342, 278],
  [34, "Dwarven Lower Village", 307, 290],
  [35, "Crimsondrop Cave", 305, 254],
  [36, "Dewdrop Colosseum", 635, 164],
  [37, "Spike Surprise"],
  [38, "Meel's Crypt"],
  [39, "Grandfrog's Backyard", 488, 195],
  [40, "Grandfrog's Gazebo", 518, 182],
  [41, "Pet Park", 600, 152],
  [42, "Grand Owl Perch", 662, 135],
  [43, "The Royal Castle"],
  [44, "Glistening Gallows", 264, 261],
  [45, "Blunder Mountain Core", 225, 279],
  [50, "YumYum Grotto", 315, 152],
  [51, "Jar Bridge", 388, 188],
  [52, "The Mimic Hole", 429, 263],
  [53, "Dessert Dunes", 505, 277],
  [54, "Salty Shores", 230, 157],
  [55, "Faraway Piers", 197, 185],
  [57, "The Grandioso Canyon", 608, 273],
  [58, "Shifty Sandbox", 552, 233],
  [59, "Pincer Plateau", 510, 192],
  [60, "Slamabam Straightaway", 490, 125],
  [61, "Deepwater Docks", 227, 215],
  [62, "The Ring", 566, 130],
  [63, "Up Up Down Down", 661, 129],
  [64, "Sands of Time", 740, 181],
  [65, "Djonnuttown", 732, 259],
  [66, "Efaunt's Tomb", 802, 221],
  [67, "Bandit Bob's Hideout", 479, 327],
  [68, "Sandstone Colosseum", 375, 274],
  [69, "Mummy Memorial"],
  [70, "Heaty Hole"],
  [71, "Gravel Tomb"],
  [72, "YumYum Islands"],
  [73, "The Oasis", 442, 208],
  [100, "Frostbite Towndra", 263, 327],
  [101, "Steep Sheep Ledge", 283, 275],
  [102, "Trappers Folley", 199, 265],
  [103, "Snowfield Outskirts", 294, 227],
  [104, "The Stache Split", 363, 191],
  [105, "Refrigeration Station", 426, 224],
  [106, "Mamooooth Mountain", 484, 239],
  [107, "Rollin' Tundra", 567, 259],
  [108, "Signature Slopes", 683, 285],
  [109, "Thermonuclear Climb", 684, 245],
  [110, "Waterlogged Entrance", 698, 208],
  [111, "Cryo Catacombs", 661, 167],
  [112, "Overpass of Sound", 611, 136],
  [113, "Crystal Basecamp", 670, 121],
  [114, "Chizoar's Cavern", 749, 126],
  [115, "Coldsnap Colosseum"],
  [116, "Wam Wonderland", 353, 135],
  [117, "Hell Hath Frozen Over", 287, 114],
  [118, "Inside the Igloo", 294, 348],
  [119, "Igloo's Basement"],
  [120, "Equinox Valley", 310, 87],
  [150, "Outer World Town", 760, 309],
  [151, "Spaceway Raceway", 717, 243],
  [152, "TV Outpost", 651, 292],
  [153, "Donut Drive-In", 587, 344],
  [154, "Outskirts of Fallstar Isle", 514, 272],
  [155, "Mountainous Deugh", 394, 298],
  [156, "Wurm Highway", 287, 321],
  [157, "Jelly Cube Bridge", 281, 234],
  [158, "Cocoa Tunnel", 216, 158],
  [159, "Standstill Plains", 314, 151],
  [160, "Shelled Shores", 446, 149],
  [161, "The Untraveled Octopath", 545, 142],
  [162, "Flamboyant Bayou", 582, 70],
  [163, "Enclave of Eyes", 686, 107],
  [164, "Astro Colosseum"],
  [165, "Enclave a la Troll", 648, 173],
  [166, "The Rift", 818, 50],
  [200, "Magma Rivertown", 737, 109],
  [201, "Naut Sake Perimeter", 691, 177],
  [202, "Niagrilled Falls", 631, 210],
  [203, "The Killer Roundabout", 647, 263],
  [204, "Cracker Jack Lake", 610, 297],
  [205, "The Great Molehill", 541, 292],
  [206, "Erruption River", 473, 268],
  [207, "Mount Doomish", 418, 280],
  [208, "OJ Bay", 400, 243],
  [209, "Lampar Lake", 341, 264],
  [210, "Spitfire River", 290, 249],
  [211, "Miner Mole Outskirts", 221, 265],
  [212, "Crawly Catacombs", 321, 357],
  [213, "The Worm Nest", 429, 377],
  [214, "KattleKruk's Volcano", 159, 272],
  [215, "Molten Colosseum", 617, 197],
  [216, "The Hole", 819, 288],
  [250, "Spirit Village", 672, 364],
  [251, "Gooble Goop Creek", 634, 354],
  [252, "Picnic Bridgeways", 571, 357],
  [253, "Irrigation Station", 540, 382],
  [254, "Troll Playground", 476, 385],
  [255, "Edge of the Valley", 401, 383],
  [256, "Bamboo Laboredge", 245, 360],
  [257, "Lightway Path", 329, 293],
  [258, "Troll Broodnest", 549, 217],
  [259, "Above the Clouds", 656, 130],
  [260, "Sleepy Skyline", 457, 153],
  [261, "Dozey Dogpark", 323, 179],
  [262, "Yolkrock Basin", 218, 189],
  [263, "Chieftain Stairway", 165, 124],
  [264, "Emperor's Castle Doorstep", 200, 103],
  [265, "Whimsical Colosseum"],
  [266, "Emperor's Castle", 238, 101],
  [300, "Shimmerfin Grove", 256, 72],
  [301, "Refraction Bend", 293, 86],
  [302, "Doodle Reef", 215, 96],
  [303, "Seaweed Street", 270, 142],
  [304, "Barnacle Curb", 202, 141],
  [305, "Balloon Bay", 226, 203],
  [306, "The Clamworks", 153, 162],
  [307, "Plastic Basin", 397, 148],
  [308, "Puffpuff Overpass", 364, 118],
  [309, "Pinpoint Summit", 357, 77],
  [310, "Middle of Nowhere", 470, 105],
  [311, "Coralcave Outskirts", 435, 75],
  [312, "Coralcave Perimeter", 401, 51],
  [315, "Deep End of the Koipond", 352, 261],
  [316, "Minefield", 456, 241],
  [317, "Pirate Upper Deck", 560, 214],
  [318, "Sushi Perimeter", 619, 179],
  [319, "Jellofish Fields", 677, 156],
  [320, "Where the Kelp Meets Trench", 720, 128],
  [321, "Trench Precipice", 792, 132],
  [322, "The Glowing Underbelly", 776, 166],
  [323, "Ancient Fissure", 744, 192],
  [324, "Molten Edge", 729, 213],
  [325, "Pirate Mess Hall", 523, 201],
  [326, "Dreadnaught Chamber", 591, 238],
];

export const GAME_MAPS: ReadonlyMap<number, GameMap> = new Map(
  ROWS.map(([map, name, x, y]) => [
    map,
    {
      name,
      world: worldOf(map),
      point:
        x === undefined || y === undefined
          ? null
          : { x: x + TO_FRAME.x, y: y + TO_FRAME.y },
    },
  ])
);

export type Portal = readonly [map: number, portal: number];

/** The portals that lead to a map from a map of its own world
 *  (`SceneTransitions`): any open one puts the map on the world map. The
 *  tutorial's maps are left out. */
export const PORTALS_TO: ReadonlyMap<number, readonly Portal[]> = new Map<
  number,
  readonly Portal[]
>([
  [1, [[0, 1]]],
  [2, [[1, 0]]],
  [3, [[32, 0]]],
  [7, [[6, 0]]],
  [9, [[15, 0]]],
  [10, [[7, 0]]],
  [11, [[10, 0]]],
  [12, [[11, 1]]],
  [13, [[16, 1]]],
  [14, [[2, 0]]],
  [15, [[8, 0]]],
  [16, [[14, 0]]],
  [17, [[14, 1]]],
  [18, [[13, 0]]],
  [19, [[16, 0]]],
  [24, [[19, 0]]],
  [25, [[3, 0]]],
  [26, [[24, 0]]],
  [27, [[26, 0]]],
  [28, [[27, 1]]],
  [30, [[13, 1]]],
  [31, [[18, 0]]],
  [32, [[12, 0]]],
  [33, [[25, 0]]],
  [34, [[33, 0]]],
  [35, [[34, 0]]],
  [
    37,
    [
      [24, 1],
      [27, 0],
    ],
  ],
  [38, [[9, 0]]],
  [39, [[2, 1]]],
  [43, [[7, 1]]],
  [44, [[35, 0]]],
  [
    45,
    [
      [44, 0],
      [45, 0],
    ],
  ],
  [51, [[50, 1]]],
  [52, [[51, 0]]],
  [53, [[52, 0]]],
  [55, [[54, 0]]],
  [57, [[53, 0]]],
  [58, [[57, 0]]],
  [59, [[58, 0]]],
  [60, [[59, 0]]],
  [
    61,
    [
      [55, 0],
      [56, 0],
    ],
  ],
  [62, [[60, 0]]],
  [63, [[62, 0]]],
  [64, [[63, 0]]],
  [65, [[64, 0]]],
  [67, [[52, 1]]],
  [69, [[64, 1]]],
  [70, [[67, 0]]],
  [102, [[100, 1]]],
  [103, [[101, 0]]],
  [104, [[103, 0]]],
  [105, [[104, 0]]],
  [106, [[105, 0]]],
  [107, [[106, 0]]],
  [108, [[107, 0]]],
  [109, [[108, 0]]],
  [110, [[109, 0]]],
  [111, [[110, 0]]],
  [112, [[111, 0]]],
  [113, [[112, 0]]],
  [116, [[104, 1]]],
  [117, [[116, 0]]],
  [118, [[100, 3]]],
  [151, [[150, 1]]],
  [152, [[151, 0]]],
  [153, [[152, 0]]],
  [154, [[153, 0]]],
  [155, [[154, 0]]],
  [156, [[155, 0]]],
  [157, [[156, 0]]],
  [158, [[157, 0]]],
  [159, [[158, 0]]],
  [160, [[159, 0]]],
  [161, [[160, 0]]],
  [162, [[161, 0]]],
  [163, [[162, 0]]],
  [201, [[200, 1]]],
  [202, [[201, 0]]],
  [203, [[202, 0]]],
  [204, [[203, 0]]],
  [205, [[204, 0]]],
  [206, [[205, 0]]],
  [207, [[206, 0]]],
  [208, [[207, 0]]],
  [209, [[208, 0]]],
  [210, [[209, 0]]],
  [211, [[210, 0]]],
  [212, [[211, 0]]],
  [213, [[212, 0]]],
  [216, [[203, 1]]],
  [251, [[250, 1]]],
  [252, [[251, 0]]],
  [253, [[252, 0]]],
  [254, [[253, 0]]],
  [255, [[254, 0]]],
  [256, [[255, 0]]],
  [257, [[256, 0]]],
  [258, [[257, 0]]],
  [259, [[258, 0]]],
  [260, [[259, 0]]],
  [261, [[260, 0]]],
  [262, [[261, 0]]],
  [263, [[262, 0]]],
  [264, [[263, 0]]],
  [301, [[300, 1]]],
  [302, [[301, 0]]],
  [303, [[302, 0]]],
  [304, [[303, 1]]],
  [305, [[304, 0]]],
  [306, [[305, 1]]],
  [307, [[303, 0]]],
  [308, [[307, 1]]],
  [309, [[308, 0]]],
  [
    310,
    [
      [307, 0],
      [310, 1],
    ],
  ],
  [311, [[310, 0]]],
  [312, [[311, 0]]],
  [315, [[305, 0]]],
  [316, [[315, 0]]],
  [317, [[316, 0]]],
  [318, [[317, 1]]],
  [319, [[318, 0]]],
  [320, [[319, 0]]],
  [321, [[320, 0]]],
  [322, [[321, 0]]],
  [323, [[322, 0]]],
  [
    324,
    [
      [323, 0],
      [324, 0],
    ],
  ],
  [325, [[317, 0]]],
  [326, [[325, 0]]],
]);

export const mapName = (map: number): string =>
  GAME_MAPS.get(map)?.name ?? `map ${map}`;

/** A name as the world map's title is read: it has no glyph for a space. */
const asRead = (name: string): string => name.replaceAll(" ", "");

/** What a read gives for a letter that something covers (#797). */
const UNREAD = "?";

/**
 * The map a read name is of; null when no map has it, or more than one could.
 * One letter may be unread: a character's own icon can reach into the title.
 */
export const mapOfReadName = (read: string): number | null => {
  const unread = [...read].filter((letter) => letter === UNREAD).length;
  if (unread > 1) {
    return null;
  }
  const fits = [...GAME_MAPS].filter(([, { name }]) => {
    const full = asRead(name);
    return (
      full.length === read.length &&
      [...full].every((letter, i) => read[i] === letter || read[i] === UNREAD)
    );
  });
  return fits.length === 1 ? fits[0]![0] : null;
};
