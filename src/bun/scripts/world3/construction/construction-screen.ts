// The Construction screen as the Script sees it (#466, #514): its points, and
// its states read from fixed pixels of a Frame (ADR 0064). A read is null when
// it cannot be told: another screen, or something over it. Nothing may be
// clicked on that answer.
//
// The masks are of the game's own drawings, whole and unscaled, so only an
// exact one counts. No Frame shows a panel's MAX LV yet: its mask is made from
// the game's font images, as the others can be, which match the Frames.

import { BUILDINGS } from "../../../../shared/construction/buildings";
import type {
  Game,
  Point,
  ReadSlotsRequest,
  SlotRead,
} from "../../../game/game";
import { headingText } from "../../_shared/game-text";
import { TIER_LABEL } from "../../world7/sushi-station/board-reader";

type Eyes = Pick<Game, "readSlots" | "readText">;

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
  game: Eyes,
  positions: Point[],
  region: ReadSlotsRequest["region"],
  sample: Point = AT_POINT
): Promise<SlotRead[]> =>
  (await game.readSlots({ positions, label: TIER_LABEL, sample, region }))
    .slots;

const brightAt = async (
  game: Eyes,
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
export const readTab = async (game: Eyes): Promise<ConstructionTab | null> => {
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

/** What the Cog board shows on its Cogs. */
export type DisplayMode = "none" | "buildRate" | "flaggyRate" | "exp";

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

const PAGE: Point = { x: 89, y: 350 };
const PAGE_DIGIT = { width: 16, height: 16, brightV: 170 } as const;
const PAGE_MASKS = [
  -521426891, -365442958, -580209319, 1206706947, 694080162, 1006285402,
  526214108, 1219693743,
];

/** The page of Spare places in view, 1 to 8. */
export const readPage = async (game: Eyes): Promise<number | null> => {
  if ((await readTab(game)) !== "cogs") {
    return null;
  }
  const [{ mask } = { mask: undefined }] = await readAt(
    game,
    [PAGE],
    PAGE_DIGIT
  );
  const page = PAGE_MASKS.indexOf(mask ?? 0);
  return page === -1 ? null : page + 1;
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
