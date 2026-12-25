// The Construction screen as the Script sees it (#466, #514): its points, and
// its states read from fixed pixels of a Frame (ADR 0064). A read is null when
// it cannot be told: another screen, or something over it. Nothing may be
// clicked on that answer.
//
// The masks are of the game's own drawings, whole and unscaled, so only an
// exact one counts. No Frame shows a panel's MAX LV yet: its mask is made from
// the game's font images, as the others can be, which match the Frames.

import { BUILDINGS } from "../../../../shared/construction/buildings";
import { SPARE_PAGE } from "../../../../shared/construction/cog-drags";
import { FLAGS } from "../../../../shared/construction/cog-slots";
import { BOARD_PLACES } from "../../../../shared/construction/rules";
import {
  type Printed,
  printedNumber,
  type Total,
  TOTALS,
} from "../../../../shared/construction/totals";
import type {
  Game,
  Point,
  ReadSlotsRequest,
  SlotRead,
} from "../../../game/game";
import { boldText, headingText, numberText } from "../../_shared/game-text";
import { TIER_LABEL } from "../../world7/sushi-station/board-reader";

type Eyes = Pick<Game, "readSlots" | "readText">;
/** What an exit cleanup has, too. */
type Glance = Pick<Game, "readSlots">;

const COLUMNS = 9;
const BUILD_SLOTS = 8;

// ── Points ──────────────────────────────────────────────────────────────────

export type ConstructionTab = "buildings" | "cogs";

export const TAB_POINTS: Readonly<Record<ConstructionTab, Point>> = {
  buildings: { x: 45, y: 67 },
  cogs: { x: 130, y: 67 },
};
export const CLOSE: Point = { x: 732, y: 67 };
/** Show or hide the progress bars, on the Buildings tab. */
export const BARS_BUTTON: Point = { x: 637, y: 60 };

/** A click here selects the Building, or lets go of it when it is selected. */
export const buildingPoint = (building: number): Point => ({
  x: 51 + 85 * (building % COLUMNS),
  y: 146 + 104 * Math.floor(building / COLUMNS),
});

/** A click here selects the Building in the Build slot, and takes it out when
 *  it is selected already. */
export const buildSlotPoint = (slot: number): Point => ({
  x: 198 + 75 * slot,
  y: 455,
});

/** Where a click selects what is in it: right of the middle, so that the one
 *  of Build slot 2 keeps off the daily gift bar. */
export const buildSlotClick = (slot: number): Point =>
  by(buildSlotPoint(slot), 12, 0);

/** The top left corner of the panel of a selected Building. No two Buildings
 *  have the same one, and none covers its own Building. */
const panelCorner = (building: number): Point => {
  const column = building % COLUMNS;
  const x = 94 + 85 * column;
  return {
    x: column < 5 ? x : Math.max(9, Math.min(428, x - 443)),
    y: Math.max(97, Math.min(203, 45 + 104 * Math.floor(building / COLUMNS))),
  };
};

const by = ({ x, y }: Point, dx: number, dy: number): Point => ({
  x: x + dx,
  y: y + dy,
});

/** The one button of the panel. What a click on it does goes by the state of
 *  the Building, so it is read right before every click. */
export const panelButton = (building: number): Point =>
  by(panelCorner(building), 289, 60);

// ── Reading ─────────────────────────────────────────────────────────────────

const AT_POINT: Point = { x: 0, y: 0 };

const readAt = async (
  game: Glance,
  positions: Point[],
  region: ReadSlotsRequest["region"],
  sample: Point = AT_POINT
): Promise<SlotRead[]> =>
  (await game.readSlots({ positions, label: TIER_LABEL, sample, region }))
    .slots;

const brightAt = async (
  game: Glance,
  positions: Point[],
  region: ReadSlotsRequest["region"]
): Promise<number[]> =>
  (await readAt(game, positions, region)).map(({ bright }) => bright);

/** Its label is white, the other tab's is dimmed. */
const TAB_LABEL = { width: 44, height: 12, brightV: 240 } as const;
const TAB_LABELS: Point[] = [
  { x: 43, y: 83 },
  { x: 130, y: 83 },
];
/** Of the open tab: 182 and 171 seen. The other one has none. */
const LABEL_BRIGHT = { from: 150, to: 200 } as const;

const isLit = (bright: number): boolean =>
  bright >= LABEL_BRIGHT.from && bright <= LABEL_BRIGHT.to;

/** The open tab of the open Construction screen. */
export const readTab = async (
  game: Glance
): Promise<ConstructionTab | null> => {
  const [buildings, cogs] = await brightAt(game, TAB_LABELS, TAB_LABEL);
  if (isLit(buildings!) && cogs === 0) {
    return "buildings";
  }
  return isLit(cogs!) && buildings === 0 ? "cogs" : null;
};

export type SwitchState = "on" | "off";

/** A light lies on one side of a switch: 4 x 4 pixels, all or none of them. */
const LIGHT = { width: 4, height: 4, brightV: 150 } as const;
const ALL_LIT = LIGHT.width * LIGHT.height;

type Switch = { off: Point; on: Point };

/** Of the Cogs tab. */
const SWITCHES = {
  shelf: { off: { x: 312, y: 73 }, on: { x: 332, y: 73 } },
  placeFlags: { off: { x: 560, y: 73 }, on: { x: 579, y: 73 } },
  trash: { off: { x: 653, y: 73 }, on: { x: 672, y: 73 } },
} as const satisfies Record<string, Switch>;

export type CogsSwitch = keyof typeof SWITCHES;

/** A switch of the Cogs tab, read on both of its sides. `shelf` is "on" while
 *  the Cog shelf is open; it slides for half a second and cannot be told then. */
export const readSwitch = async (
  game: Eyes,
  which: CogsSwitch
): Promise<SwitchState | null> => {
  if ((await readTab(game)) !== "cogs") {
    return null;
  }
  const { off, on } = SWITCHES[which];
  const [offLit, onLit] = await brightAt(game, [off, on], LIGHT);
  if (offLit === ALL_LIT && onLit === 0) {
    return "off";
  }
  return onLit === ALL_LIT && offLit === 0 ? "on" : null;
};

/** A click here switches Place Flags. It also lets go of a selected Flag, as
 *  any click does that is not on a place. */
export const PLACE_FLAGS: Point = { x: 500, y: 70 };
export const SHELF: Point = { x: 300, y: 67 };
/** A click here switches trash, on which a click on a Cog deletes it. */
export const TRASH: Point = { x: 650, y: 67 };
/** The tab bar between its tabs and the switches: a click there does nothing
 *  but let go of a selected Flag. */
export const NEUTRAL: Point = { x: 210, y: 67 };

// ── Cog slots and Flags ─────────────────────────────────────────────────────

const BOARD_COLUMNS = 12;
const SIDE_ROWS = 12;

const isOnBoard = (slot: number): boolean => slot < BOARD_PLACES;

/** The top left corner of a Cog slot's tile, by its index in `FlagU`. */
const tileCorner = (slot: number): Point => {
  if (isOnBoard(slot)) {
    return {
      x: 188 + 47 * (slot % BOARD_COLUMNS),
      y: 108 + 47 * Math.floor(slot / BOARD_COLUMNS),
    };
  }
  const k = slot - BOARD_PLACES;
  return {
    x: 157 + 592 * Math.floor(k / SIDE_ROWS),
    y: 96 + 33 * (k % SIDE_ROWS),
  };
};

export const cogSlotPoint = (slot: number): Point =>
  isOnBoard(slot) ? by(tileCorner(slot), 21, 21) : by(tileCorner(slot), 15, 15);

/** What stands on a Cog slot. "open" says nothing of a Cog on it. */
export type CogSlotState = "open" | "locked" | "flag";

type Strip = {
  /** From the tile's corner to the middle of the strip. */
  at: Point;
  brightV: number;
  masks: ReadonlyMap<number, CogSlotState>;
};

/** Parts of a tile that a Cog does not cover (its left edge), or that differ
 *  with a Flag, and at several heights: the red label with a Flag's progress
 *  covers some of them, also of the places around. A Flag is purple or red. */
const CENTRE = { width: 24, height: 6 } as const;
const EDGE = { width: 4, height: 6 } as const;
type Strips = { centre: readonly Strip[]; edge: readonly Strip[] };
const BOARD_STRIPS: Strips = {
  centre: [
    {
      at: { x: 21, y: 6 },
      brightV: 115,
      masks: new Map([
        [1380593621, "locked"],
        [-1987322594, "flag"],
      ]),
    },
    {
      at: { x: 21, y: 15 },
      brightV: 115,
      masks: new Map([
        [-730277430, "locked"],
        [278161368, "flag"],
      ]),
    },
    // Of a red Flag it is as without one.
    {
      at: { x: 21, y: 28 },
      brightV: 90,
      masks: new Map([[736550255, "flag"]]),
    },
  ],
  edge: [
    { at: { x: 2, y: 6 }, brightV: 130, masks: new Map([[817000536, "open"]]) },
    {
      at: { x: 2, y: 15 },
      brightV: 130,
      masks: new Map([[640321049, "open"]]),
    },
  ],
};
const SIDE_STRIPS: Strips = {
  centre: [
    {
      at: { x: 15, y: 4 },
      brightV: 115,
      masks: new Map([
        [-268298024, "locked"],
        [-1685094191, "flag"],
      ]),
    },
    {
      at: { x: 15, y: 26 },
      brightV: 90,
      masks: new Map([
        [-1133896249, "locked"],
        [973082831, "flag"],
        [946827272, "flag"],
      ]),
    },
  ],
  edge: [
    {
      at: { x: 2, y: 4 },
      brightV: 130,
      masks: new Map([[-585536306, "open"]]),
    },
    {
      at: { x: 2, y: 26 },
      brightV: 130,
      masks: new Map([[-740664326, "open"]]),
    },
  ],
};

/** The state of each of these Cog slots, on the open Cogs tab. Null where no
 *  part of the tile reads, or two of them disagree. */
export const readCogSlots = async (
  game: Eyes,
  slots: readonly number[]
): Promise<(CogSlotState | null)[]> => {
  const seen = slots.map(() => new Set<CogSlotState>());
  for (const part of ["centre", "edge"] as const) {
    const strips = slots.flatMap((slot, i) =>
      (isOnBoard(slot) ? BOARD_STRIPS : SIDE_STRIPS)[part].map((strip) => ({
        i,
        point: by(tileCorner(slot), strip.at.x, strip.at.y),
        ...strip,
      }))
    );
    const size = part === "centre" ? CENTRE : EDGE;
    for (const brightV of new Set(strips.map((strip) => strip.brightV))) {
      const same = strips.filter((strip) => strip.brightV === brightV);
      const reads = await readAt(
        game,
        same.map(({ point }) => point),
        { ...size, brightV }
      );
      for (const [n, { i, masks }] of same.entries()) {
        const state = masks.get(reads[n]!.mask ?? 0);
        if (state !== undefined) {
          seen[i]!.add(state);
        }
      }
    }
  }
  return seen.map((states) => (states.size === 1 ? [...states][0]! : null));
};

/** "Unlock Progress" on the box over a selected Flag. The box ends right above
 *  its Cog slot and covers the ones above it. */
const BOX_TITLE = { width: 44, height: 10, brightV: 200 } as const;
const BOX_MASK = 1231242911;
const boxTitle = (slot: number): Point => {
  if (isOnBoard(slot)) {
    return by(tileCorner(slot), -9, -31);
  }
  const k = slot - BOARD_PLACES;
  return {
    x: 147 + 558 * Math.floor(k / SIDE_ROWS),
    y: 65 + 33 * (k % SIDE_ROWS),
  };
};

/** Which of these Cog slots has the box over it. */
export const readFlagBox = async (
  game: Eyes,
  slots: readonly number[]
): Promise<number | "none" | null> => {
  const reads = await readAt(game, slots.map(boxTitle), BOX_TITLE);
  const at = reads.findIndex(({ mask }) => mask === BOX_MASK);
  if (at !== -1) {
    return slots[at]!;
  }
  return (await readTab(game)) === "cogs" ? "none" : null;
};

/** The Flags that stand, by the line "Flags Placed: 3/4". */
export const readFlagsPlaced = async (game: Eyes): Promise<number | null> => {
  const { text } = await game.readText(
    headingText({ x: 440, y: 52, width: 130 })
  );
  const [, placed] = new RegExp(
    `^FlagsPlaced\\?*([O1-${FLAGS}])\\?*${FLAGS}$`
  ).exec(text) ?? [null, null];
  return placed ? Number(placed.replace("O", "0")) : null;
};

/** Where the line of each total starts, and what ends it. */
const TOTAL_LINES = {
  buildRate: { y: 387, unit: "/HR" },
  playerExp: { y: 430, unit: "%" },
  flaggyRate: { y: 473, unit: "/HR" },
} as const satisfies Record<Total, { y: number; unit: string }>;

/** The three totals under the Spare places. */
export const readTotals = async (
  game: Eyes
): Promise<Record<Total, Printed> | null> => {
  const totals: Partial<Record<Total, Printed>> = {};
  for (const total of TOTALS) {
    const { y, unit } = TOTAL_LINES[total];
    const { text } = await game.readText(numberText({ x: 6, y, width: 128 }));
    const printed = text.endsWith(unit)
      ? printedNumber(text.slice(0, -unit.length))
      : null;
    if (printed === null) {
      return null;
    }
    totals[total] = printed;
  }
  return totals as Record<Total, Printed>;
};

/** What the Cog board shows on its Cogs. */
export type DisplayMode = "none" | "buildRate" | "flaggyRate" | "exp";

/** A click here goes on to the next mode: none, build, Flaggy, EXP. */
export const DISPLAY_SWITCH: Point = { x: 375, y: 64 };
const DISPLAY: Point = { x: 375, y: 58 };
const DISPLAY_LABEL = { width: 40, height: 14, brightV: 240 } as const;
const DISPLAY_BRIGHT = new Map<number, DisplayMode>([
  [0, "none"],
  [136, "buildRate"],
  [180, "flaggyRate"],
  [101, "exp"],
]);

export const readDisplay = async (game: Eyes): Promise<DisplayMode | null> => {
  if ((await readTab(game)) !== "cogs") {
    return null;
  }
  const [bright] = await brightAt(game, [DISPLAY], DISPLAY_LABEL);
  return DISPLAY_BRIGHT.get(bright!) ?? null;
};

/** One page back or on. At the first and the last page nothing happens. */
export const PAGE_ARROWS = {
  back: { x: 35, y: 350 },
  on: { x: 106, y: 350 },
} as const satisfies Record<string, Point>;
const PAGE: Point = { x: 89, y: 350 };
const PAGE_DIGIT = { width: 16, height: 16, brightV: 170 } as const;
const PAGE_MASKS = [
  -521426891, -365442958, -580209319, 1206706947, 694080162, 1006285402,
  526214108, 1219693743,
];

export type PageSeen = {
  page: number | null;
  /** The Frame the number is on, as in `SlotsRead`. */
  frame?: string;
};

/** The page of Spare places in view, 1 to 8, and the Frame it was read on. */
export const readPageSeen = async (game: Eyes): Promise<PageSeen> => {
  if ((await readTab(game)) !== "cogs") {
    return { page: null };
  }
  const { slots, frame } = await game.readSlots({
    positions: [PAGE],
    label: TIER_LABEL,
    sample: AT_POINT,
    region: PAGE_DIGIT,
  });
  const page = PAGE_MASKS.indexOf(slots[0]?.mask ?? 0);
  return { page: page === -1 ? null : page + 1, frame };
};

export const readPage = async (game: Eyes): Promise<number | null> =>
  (await readPageSeen(game)).page;

/** What lies on a Spare place, by its picture. "other" is a Cog that no maker
 *  gives, or something over the place. */
export type SpareSeen = "empty" | "cog" | "jewel" | "small" | "other";

const SPARE_COLUMNS = 3;
const SPARE_PICTURE = { width: 34, height: 24, brightV: 150 } as const;
/** Made from the game's pictures, which are drawn whole and unscaled: of every
 *  kind and shape that makers 1 to 4 make (the last ones, Superb and Ulti,
 *  share most), of Jewel Cogs and of Small cogs. */
const SPARE_PICTURES = new Map<number, SpareSeen>([
  ...[
    477881576, -822245738, -25527202, -247618530, 94771549, 742338163,
    -2007078653, -2116780514, -1161442423, 1134817389, -948583729, 495097573,
    -1127049458, 1249397204, 760367045, -1004524485, 632709240, 445412264,
    -1541207872, 698621255,
    // With a boost: the arrows and the like.
    868242893, -1555238056, -1286999062, -2084996834, 241404414, -1201072188,
    -1761885661, -1747140947, -9017675, -1854149883, 521633036, -1188540209,
    -1825015828, -803650877, 847016665,
  ].map((mask) => [mask, "cog"] as const),
  ...[1147772989, -1626684925].map((mask) => [mask, "jewel"] as const),
  ...[
    1088018787, 1202719543, -546796951, 1281504705, -1313335483, -608902906,
    1516818212, 2136706994, 308505328, -619215888,
  ].map((mask) => [mask, "small"] as const),
]);

const SPARE_MIDDLES: Point[] = Array.from({ length: SPARE_PAGE }, (_, i) => ({
  x: 23 + 47 * (i % SPARE_COLUMNS),
  y: 124 + 47 * Math.floor(i / SPARE_COLUMNS),
}));

const spareSeen = ({ bright, mask }: SlotRead): SpareSeen =>
  bright === 0 ? "empty" : (SPARE_PICTURES.get(mask ?? 0) ?? "other");

/** The Spare places of the page in view, in their order. */
export const readSpares = async (game: Eyes): Promise<SpareSeen[]> =>
  (await readAt(game, SPARE_MIDDLES, SPARE_PICTURE)).map(spareSeen);

/** What lies on a Spare place, with what tells the Small cogs apart: the
 *  shape, and the colour at one point of it. */
export type SparePicture = { seen: SpareSeen; mask: number; colour: string };

/** As `readSpares`, with the hash of the one Frame it is all read off. */
export const readSparePictures = async (
  game: Glance
): Promise<{ pictures: SparePicture[]; frame: string | undefined }> => {
  const { slots, frame } = await game.readSlots({
    positions: SPARE_MIDDLES,
    label: TIER_LABEL,
    sample: { x: -9, y: 12 },
    region: SPARE_PICTURE,
  });
  const pictures = slots.map((spare) => {
    const { h, s, v } = spare.hsv;
    return {
      seen: spareSeen(spare),
      mask: spare.mask ?? 0,
      colour: `${h},${s},${v}`,
    };
  });
  return { pictures, frame };
};

// ── The Cog shelf ───────────────────────────────────────────────────────────

const MAKER_STEP = 95;

/** A click here takes a new Cog from the maker, 0 to 3. */
export const collectPoint = (maker: number): Point => ({
  x: 291,
  y: 129 + MAKER_STEP * maker,
});

/** The letters of COLLECT, which is dark while none waits. The lit one looks
 *  the same at every maker. */
const COLLECT_LETTERS = { width: 44, height: 14, brightV: 110 } as const;
const COLLECT_DARK_MASK = 1076685433;
/** The count's letters are the bold ones in a duller colour. The end of the
 *  maker's name can stand before it. */
const COUNT_FILL_V = 170;

/** How many Cogs wait at a maker, by "18 LEFT" on the open shelf. The maker's
 *  level is there in its place while none does. */
export const readWaiting = async (
  game: Eyes,
  maker: number
): Promise<number | null> => {
  const { text } = await game.readText({
    ...boldText({ x: 254, y: 110 + MAKER_STEP * maker, width: 68 }),
    fillV: COUNT_FILL_V,
  });
  const [, count] = /(?:^|\?)(\d+)\?E\?T$/.exec(text) ?? [];
  if (count !== undefined) {
    return Number(count);
  }
  const [collect] = await readAt(game, [collectPoint(maker)], COLLECT_LETTERS);
  return collect?.mask === COLLECT_DARK_MASK ? 0 : null;
};

const BARS_LABEL: Point = { x: 644, y: 72 };
const BARS_REGION = { width: 40, height: 16, brightV: 150 } as const;
/** The eye is open, 165, or shut, 8. */
const BARS_BRIGHT = { on: 120, off: 40 } as const;

/** Whether the Buildings tab shows the progress bars and marks. */
export const readBars = async (game: Eyes): Promise<SwitchState | null> => {
  if ((await readTab(game)) !== "buildings") {
    return null;
  }
  const [bright] = await brightAt(game, [BARS_LABEL], BARS_REGION);
  if (bright! >= BARS_BRIGHT.on) {
    return "on";
  }
  return bright! > 0 && bright! <= BARS_BRIGHT.off ? "off" : null;
};

// ── The Buildings tab ───────────────────────────────────────────────────────

/** What stands over a Building. "payable" and "short" are Unpaid levels, whose
 *  salts are there or not. */
export type BuildingMark =
  | "building"
  | "full"
  | "payable"
  | "short"
  | "highest";

/** Two letters under the bar, of "BUILD" or of "MAX LV". */
const UNDER_BAR = { width: 7, height: 6, brightV: 230 } as const;
const BUILD_MASK = 2095896998;
const MAX_LV_MASK = -534520671;
/** "DONE" on the bar. */
const ON_BAR = { width: 28, height: 10, brightV: 240 } as const;
const DONE_MASK = -831806550;
/** "UPG" under the arrow, which is green when the salts are there. */
const UNDER_ARROW = { width: 20, height: 5, brightV: 110 } as const;
const UPG_MASK = -80827820;
const ARROW: Point = { x: -1, y: -18 };
const GREEN_S = 60;

/** A point beside each Building's bar, given for the first one. */
const beside = (x: number, y: number): Point[] =>
  BUILDINGS.map((_, building) => ({
    x: x + 85 * (building % COLUMNS),
    y: y + 103 * Math.floor(building / COLUMNS),
  }));

/**
 * The mark of each of the 27 Buildings. The bars must be on and no panel open,
 * as a panel covers marks. Null where none reads: a Building at level 0 has
 * none.
 */
export const readMarks = async (
  game: Eyes
): Promise<(BuildingMark | null)[]> => {
  const under = await readAt(game, beside(44, 126), UNDER_BAR);
  const bars = await readAt(game, beside(52, 114), ON_BAR);
  const arrows = await readAt(game, beside(77, 128), UNDER_ARROW, ARROW);
  return BUILDINGS.map((_, building) => {
    if (arrows[building]!.mask === UPG_MASK) {
      return arrows[building]!.hsv.s >= GREEN_S ? "payable" : "short";
    }
    if (under[building]!.mask === MAX_LV_MASK) {
      return "highest";
    }
    if (under[building]!.mask !== BUILD_MASK) {
      return null;
    }
    return bars[building]!.mask === DONE_MASK ? "full" : "building";
  });
};

export type BuildSlotSeen = { trimmed: boolean; taken: boolean };

/** The picture in a Build slot, and its frame under it. */
const SLOT_PICTURE = { width: 34, height: 34, brightV: 150 } as const;
const SLOT_FRAME: Point = { x: 0, y: 29 };
/** An empty slot is one flat colour: gold, or too dark to count. */
const EMPTY_TRIMMED = 971;
const GOLD = { h: 23, s: 140, v: 246 } as const;
const BROWN = { h: 13, s: 156, v: 88 } as const;
const isColour = (
  seen: SlotRead["hsv"],
  { h, s, v }: SlotRead["hsv"]
): boolean =>
  Math.abs(seen.h - h) <= 3 &&
  Math.abs(seen.s - s) <= 12 &&
  Math.abs(seen.v - v) <= 12;

/** The 8 Build slots. Null for one that looks like neither a Trimmed one nor a
 *  plain one, as one the account does not have may. */
export const readBuildSlots = async (
  game: Eyes
): Promise<(BuildSlotSeen | null)[]> => {
  const slots = await readAt(
    game,
    Array.from({ length: BUILD_SLOTS }, (_, slot) => buildSlotPoint(slot)),
    SLOT_PICTURE,
    SLOT_FRAME
  );
  return slots.map(({ hsv, bright }) => {
    if (isColour(hsv, GOLD)) {
      return { trimmed: true, taken: bright !== EMPTY_TRIMMED };
    }
    return isColour(hsv, BROWN) ? { trimmed: false, taken: bright > 0 } : null;
  });
};

/** Two joints of the panel's frame, on its left side. The arrow of a Building
 *  beside the panel is drawn over the upper one (seen live, #514); no mark
 *  reaches the lower one of such a panel. So either of them will do. */
const PANEL_JOINT = { width: 12, height: 8, brightV: 150 } as const;
const PANEL_JOINTS = [
  { dy: 10, mask: -988048114 },
  { dy: 200, mask: 1475146660 },
] as const;

/** The selected Building, by where its panel is. */
export const readSelected = async (
  game: Eyes
): Promise<number | "none" | null> => {
  // One read, so that both joints are of the same Frame.
  const joints = await readAt(
    game,
    PANEL_JOINTS.flatMap(({ dy }) =>
      BUILDINGS.map((_, building) => by(panelCorner(building), 14, dy))
    ),
    PANEL_JOINT
  );
  const selected = joints.findIndex(
    ({ mask }, i) =>
      mask === PANEL_JOINTS[Math.floor(i / BUILDINGS.length)]!.mask
  );
  if (selected !== -1) {
    return selected % BUILDINGS.length;
  }
  return (await readTab(game)) === "buildings" ? "none" : null;
};

/** What the button of a panel does: "build" puts the Building in the first
 *  empty Build slot, or finishes a Full one; "stop" takes it out; "upgrade"
 *  pays the level, "short" lacks the salts for it; "highest" does nothing. */
export type PanelButton = "build" | "stop" | "upgrade" | "short" | "highest";

/** Without the edges, where some of the drawings end earlier. */
const BUTTON = { width: 76, height: 14, brightV: 120 } as const;
const BUTTON_MASKS = new Map<number, PanelButton>([
  [837241611, "build"],
  [-1171967956, "stop"],
  [737188061, "upgrade"],
  [135694296, "short"],
  [35682470, "highest"],
]);

export type BuildingPanel = { level: number; button: PanelButton };

/** A name as the font of the panel reads: its "0" is its "O". */
const onScreen = (text: string): string =>
  text.replaceAll(" ", "").replaceAll("0", "O").replaceAll("j", "i");

/**
 * The panel of the Building, when it is this Building's: where it is and the
 * name on it both say so. Null when any part of it does not read.
 */
export const readPanel = async (
  game: Eyes,
  building: number
): Promise<BuildingPanel | null> => {
  if ((await readSelected(game)) !== building) {
    return null;
  }
  const corner = panelCorner(building);
  const { text } = await game.readText(
    headingText({ ...by(corner, 85, 20), width: 260 })
  );
  // Of "Lv.172/280" the font has neither the point nor the stroke.
  const parts = /^(.+)Lv[,?]([\dO]+)\?[\dO]+$/.exec(text);
  const [{ mask } = { mask: undefined }] = await readAt(
    game,
    [by(corner, 288, 59)],
    BUTTON
  );
  const button = BUTTON_MASKS.get(mask ?? 0);
  return parts?.[1] === onScreen(BUILDINGS[building]!.name) && button
    ? { level: Number(parts[2]!.replaceAll("O", "0")), button }
    : null;
};

/**
 * How many salts the open panel of the Building asks for, such as the 88 of
 * "77/88" or the 214 under "10.1M/"; null when that does not read.
 */
export const readPrice = async (
  game: Eyes,
  building: number
): Promise<number | null> => {
  const corner = panelCorner(building);
  const read = async (dy: number): Promise<string> =>
    (await game.readText(boldText({ ...by(corner, 104, dy), width: 100 })))
      .text;
  // The salt's picture before them reads as "?".
  const price =
    /^\?*(\d+)$/.exec(await read(60)) ?? /\/(\d+)$/.exec(await read(52));
  return price ? Number(price[1]) : null;
};
