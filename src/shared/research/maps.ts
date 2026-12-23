/**
 * The maps the Observations are on, as the game's code has them: its map
 * names, and where each map lies on the world map (`MapDetails[map][2]`).
 * @see docs/game-data/research.md
 */

export type Point = { readonly x: number; readonly y: number };

export type ObservationMap = {
  name: string;
  /** The world map's tab it is on, 1 to 7. */
  world: number;
  /** Its point on the world map, on the Frame; null when it has none. */
  point: Point | null;
  /** For a map without a point: the map whose portal leads to it. */
  portalFrom: string | null;
};

const MAPS_PER_WORLD = 50;
const worldOf = (map: number): number => Math.floor(map / MAPS_PER_WORLD) + 1;
/** From the game's own numbers to the middle of the point on the Frame. */
const TO_FRAME: Point = { x: 15, y: 47 };

type Entry = [map: number, details: ObservationMap];

const onWorldMap = (map: number, name: string, x: number, y: number): Entry => [
  map,
  {
    name,
    world: worldOf(map),
    point: { x: x + TO_FRAME.x, y: y + TO_FRAME.y },
    portalFrom: null,
  },
];

const byPortal = (map: number, name: string, portalFrom: string): Entry => [
  map,
  {
    name,
    world: worldOf(map),
    point: null,
    portalFrom,
  },
];

/** By map number, every map an Observation is on. */
export const OBSERVATION_MAPS: ReadonlyMap<number, ObservationMap> = new Map([
  onWorldMap(1, "Spore Meadows", 603, 190),
  onWorldMap(11, "Echoing Egress", 356, 208),
  onWorldMap(12, "Slip Slidy Ledges", 254, 223),
  onWorldMap(14, "Valley Of The Beans", 637, 220),
  onWorldMap(15, "Rats Nest", 501, 136),
  onWorldMap(16, "Jungle Perimeter", 707, 236),
  onWorldMap(17, "Birch Enclave", 672, 170),
  onWorldMap(18, "Hollowed Trunk", 765, 169),
  onWorldMap(19, "Winding Willows", 755, 256),
  onWorldMap(24, "Vegetable Patch", 670, 269),
  onWorldMap(26, "Forest Outskirts", 627, 299),
  onWorldMap(27, "Encroaching Forest Villas", 545, 333),
  onWorldMap(51, "Jar Bridge", 388, 188),
  onWorldMap(53, "Dessert Dunes", 505, 277),
  onWorldMap(59, "Pincer Plateau", 510, 192),
  onWorldMap(61, "Deepwater Docks", 227, 215),
  onWorldMap(62, "The Ring", 566, 130),
  onWorldMap(64, "Sands of Time", 740, 181),
  onWorldMap(65, "Djonnuttown", 732, 259),
  byPortal(69, "Mummy Memorial", "Sands of Time"),
  byPortal(70, "Heaty Hole", "Bandit Bob's Hideout"),
  onWorldMap(73, "The Oasis", 442, 208),
  onWorldMap(110, "Waterlogged Entrance", 698, 208),
  onWorldMap(118, "Inside the Igloo", 294, 348),
  onWorldMap(154, "Outskirts of Fallstar Isle", 514, 272),
  onWorldMap(157, "Jelly Cube Bridge", 281, 234),
  onWorldMap(159, "Standstill Plains", 314, 151),
  onWorldMap(163, "Enclave of Eyes", 686, 107),
  onWorldMap(166, "The Rift", 818, 50),
  onWorldMap(300, "Shimmerfin Grove", 256, 72),
  onWorldMap(301, "Refraction Bend", 293, 86),
  onWorldMap(302, "Doodle Reef", 215, 96),
  onWorldMap(303, "Seaweed Street", 270, 142),
  onWorldMap(304, "Barnacle Curb", 202, 141),
  onWorldMap(305, "Balloon Bay", 226, 203),
  onWorldMap(307, "Plastic Basin", 397, 148),
  onWorldMap(308, "Puffpuff Overpass", 364, 118),
  onWorldMap(309, "Pinpoint Summit", 357, 77),
  onWorldMap(311, "Coralcave Outskirts", 435, 75),
  onWorldMap(312, "Coralcave Perimeter", 401, 51),
  onWorldMap(315, "Deep End of the Koipond", 352, 261),
  onWorldMap(316, "Minefield", 456, 241),
]);
