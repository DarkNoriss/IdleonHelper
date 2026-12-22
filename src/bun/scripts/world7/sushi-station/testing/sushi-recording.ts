// Builds Sushi Station Recordings for tests (ADR 0003): the looks a Sushi
// Script makes, answered from Boards written as text (`parseBoard` tokens),
// so a test reads as the screens the Run saw and the input it sent.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { COLUMNS, parseBoard } from "@/shared/sushi/board";
import type {
  Hsv,
  Point,
  SlotRead,
  SlotsRead,
  Target,
} from "../../../../game/game";
import type {
  RecordedLook,
  RecordedSave,
  Recording,
  RecordingStep,
} from "../../../../game/recording";
import { LAVA_MESSAGE } from "../../../game-nav/lava-message";
import { boardRequest, slotPositions } from "../board-reader";
import { BUCKS_TEXT_REQUEST } from "../bucks-text";
import { firePoint, fireRequest, firesReadRequest } from "../fires";
import { FUEL_BAR_REQUEST, FUEL_BAR_SETTLE_MS } from "../fuel-bar";
import { FUEL_TEXT_REQUEST } from "../fuel-text";
import { LEVEL_UP_BADGE } from "../knowledge-tab";
import { BUCKS_TILES, SHAKER_CONFIRM_MS, shakerPanelRequest } from "../shakers";
import {
  lvRequest,
  PURCHASE_CONFIRM_MS,
  RESEARCH_BANNER,
  rowY,
  SCROLL_HANDLE,
  scrollPoint,
} from "../shop";
import {
  GLOVE_REQUEST,
  GLOVE_SETTLE_MS,
  type MoveMode,
  STATION_TABS,
  type StationTab,
  TAB_POINTS,
  TAB_REQUEST,
  TAB_LATE_MS,
  TAB_SETTLE_MS,
  TIER_VISION,
} from "../station";

const PANEL = { h: 64, s: 84, v: 70 };
const REGULAR = { h: 65, s: 99, v: 49 };
/** The Hot Plate's corner as #208 measured it. */
const HOT_PLATE = { h: 175, s: 207, v: 106 };

/** One Slot's read: a Tier label, an empty Slot, an Unreadable sushi or a locked position. */
const slotRead = (
  token: number | null | "unreadable" | "locked",
  hot = false
): SlotRead => {
  const read = plainRead(token);
  return hot ? { ...read, hsv: HOT_PLATE } : read;
};

const plainRead = (token: number | null | "unreadable" | "locked"): SlotRead =>
  token === "locked"
    ? { value: null, best: 40, nextBest: 41, nearest: 0, hsv: PANEL, bright: 0 }
    : token === null
      ? {
          value: null,
          best: 40,
          nextBest: 41,
          nearest: 0,
          hsv: REGULAR,
          bright: 0,
        }
      : token === "unreadable"
        ? {
            value: null,
            best: 9,
            nextBest: 10,
            nearest: 0,
            hsv: REGULAR,
            bright: 450,
          }
        : {
            value: token,
            best: 0,
            nextBest: 9,
            nearest: token % 10,
            hsv: REGULAR,
            bright: 500,
          };

/** The read of a Board written as `parseBoard` rows. */
export const slotsOf = (
  rows: readonly string[],
  timedOut = false
): SlotsRead => ({
  slots: parseBoard(rows).positions.map((p) =>
    p.kind === "locked" ? slotRead("locked") : slotRead(p.sushi, p.plate === 1)
  ),
  timedOut,
});

const sighting = (point: Point) => ({ point, score: 0.95 });

/** Where the inactive SUSHI and UPGRADE tab labels sit (#209). */
export const SUSHI_TAB_POINT: Point = TAB_POINTS.sushi;
export const UPGRADE_TAB_POINT: Point = TAB_POINTS.upgrade;
export const BONUS_TAB_POINT: Point = TAB_POINTS.bonus;

const TAB_INDEX: Record<StationTab, number> = {
  sushi: 0,
  upgrade: 1,
  bonus: 2,
};

/** The tab icons' read with `active` active (its outline dark), or none. */
const tabRead = (active: StationTab | null, timedOut = false): SlotsRead => ({
  slots: [0, 1, 2].map((i) => ({
    ...slotRead(null),
    bright: active !== null && TAB_INDEX[active] === i ? 930 : 1000,
    mask: active !== null && TAB_INDEX[active] === i ? 7 : 1,
  })),
  timedOut,
});

/** One read of the tab icons: which tab is active. */
export const tabLook = (active: StationTab | null): RecordedLook => ({
  op: "readSlots",
  request: TAB_REQUEST,
  result: tabRead(active),
});

/** The wait after a click on `after`'s label, from `before` active; timed out when it stays. */
export const tabWaitLook = (
  before: StationTab | null,
  after: StationTab | null,
  clicked: StationTab = after ?? "sushi"
): RecordedLook => ({
  op: "readSlots",
  request: {
    ...TAB_REQUEST,
    until: {
      previous: tabRead(before).slots,
      watch: [TAB_INDEX[clicked]],
      timeoutMs: TAB_SETTLE_MS,
      compare: "pixels",
    },
  },
  result: tabRead(after, before === after),
});

/**
 * The longer wait after a tab click the first wait did not see (#314):
 * from `stillActive`, to `after`; timed out when it stays.
 */
export const tabLateLook = (
  stillActive: StationTab | null,
  after: StationTab | null,
  clicked: StationTab = after ?? "sushi"
): RecordedLook => ({
  op: "readSlots",
  request: {
    ...TAB_REQUEST,
    until: {
      previous: tabRead(stillActive).slots,
      watch: [TAB_INDEX[clicked]],
      timeoutMs: TAB_LATE_MS,
      compare: "pixels",
    },
  },
  result: tabRead(after, stillActive === after),
});

/**
 * The station's tabs: open on the SUSHI tab, on the UPGRADE tab, on another
 * tab (BONUS: both labels inactive), or not open.
 */
export const stationLook = (
  state: "sushi-tab" | "upgrade-tab" | "other-tab" | "closed"
): RecordedLook => ({
  op: "look",
  targets: STATION_TABS,
  sightings: {
    sushiTab:
      state === "other-tab" || state === "upgrade-tab"
        ? [sighting(SUSHI_TAB_POINT)]
        : [],
    upgradeTab:
      state === "closed" || state === "upgrade-tab"
        ? []
        : [sighting(UPGRADE_TAB_POINT)],
  },
});

/**
 * The shop's scrollbar handle with `top` on top (the handle's centre sits
 * where a click puts that row on top, #276), or no handle seen.
 */
export const handleLook = (top: number | null): RecordedLook => ({
  op: "look",
  target: SCROLL_HANDLE,
  sightings: top === null ? [] : [sighting(scrollPoint(top))],
});

/** The RESEARCH banners on the shop's visible rows (0-5). */
export const bannerLook = (rows: readonly number[]): RecordedLook => ({
  op: "look",
  target: RESEARCH_BANNER,
  sightings: rows.map((r) => sighting({ x: 372, y: rowY(r) + 11 })),
});

/** Doubler mode's toggle, on or off. */
export const doublerLook = (target: Target, on: boolean): RecordedLook => ({
  op: "look",
  target,
  sightings: on ? [sighting(DOUBLER_POINT)] : [],
});
export const DOUBLER_POINT: Point = { x: 700, y: 40 };

const lvRead = (mask: number, timedOut = false): SlotsRead => ({
  slots: [{ ...slotRead(null), bright: mask === 0 ? 0 : 120, mask }],
  timedOut,
});

/** A shop row's `Lv` text read once: `mask` stands for the text shown. */
export const lvLook = (row: number, mask: number): RecordedLook => ({
  op: "readSlots",
  request: lvRequest(row),
  result: lvRead(mask),
});

/** The confirm read after a click on UPGRADE: `after` is the mask at the end, timed out when unchanged. */
export const lvConfirmLook = (
  row: number,
  before: number,
  after: number
): RecordedLook => ({
  op: "readSlots",
  request: {
    ...lvRequest(row),
    until: {
      previous: lvRead(before).slots,
      watch: [0],
      timeoutMs: PURCHASE_CONFIRM_MS,
      compare: "pixels",
    },
  },
  result: lvRead(after, after === before),
});

/** The fuel bar's Tier label read once: `tier`, or null when it does not read. */
export const fuelBarLook = (tier: number | null): RecordedLook => ({
  op: "readSlots",
  request: FUEL_BAR_REQUEST,
  result: {
    slots: [slotRead(tier === null ? "unreadable" : tier)],
    timedOut: false,
  },
});

/**
 * The fuel line read (ADR 0041): "Fuel:", `shown` ("20", "28.4B") and the
 * flame, each glyph its own place; null, a line that does not read.
 */
export const fuelTextLook = (shown: string | null): RecordedLook => ({
  op: "readText",
  request: FUEL_TEXT_REQUEST,
  result:
    shown === null
      ? { text: "?", places: [] }
      : {
          text: `Fuel:${shown}?`,
          places: [
            ...[..."Fuel:", ...shown].map((text, i) => ({
              x: 812 + 7 * i,
              width: 6,
              text,
              nearest: text,
              best: 0,
              nextBest: 9,
            })),
            {
              x: 812 + 7 * (5 + shown.length) + 3,
              width: 11,
              text: null,
              nearest: "l",
              best: 15,
              nextBest: 17,
            },
          ],
        },
});

/**
 * The bucks line read (ADR 0047): `shown` ("2.16e35"), each glyph its own
 * place; null, a line that does not read.
 */
export const bucksTextLook = (shown: string | null): RecordedLook => ({
  op: "readText",
  request: BUCKS_TEXT_REQUEST,
  result:
    shown === null
      ? { text: "?", places: [] }
      : {
          text: shown,
          places: [...shown].map((text, i) => ({
            x: 850 + 15 * i,
            width: 14,
            text,
            nearest: text,
            best: 0,
            nextBest: 9,
          })),
        },
});

/** The wait for the fuel bar's label after clicks the first read did not show yet. */
export const fuelBarWaitLook = (
  before: number,
  after: number
): RecordedLook => ({
  op: "readSlots",
  request: {
    ...FUEL_BAR_REQUEST,
    until: {
      previous: [slotRead(before)],
      watch: [0],
      timeoutMs: FUEL_BAR_SETTLE_MS,
    },
  },
  result: { slots: [slotRead(after)], timedOut: before === after },
});

export const gloveLook = (move: MoveMode): RecordedLook => ({
  op: "readSlots",
  request: GLOVE_REQUEST,
  result: {
    slots: [
      {
        ...slotRead(null),
        hsv:
          move === "on"
            ? { h: 2, s: 125, v: 255 }
            : move === "off"
              ? { h: 2, s: 183, v: 239 }
              : { h: 64, s: 84, v: 70 },
      },
    ],
    timedOut: false,
  },
});

/**
 * The wait for the glove after a click that the first read did not show
 * taken yet: it answers `after` (timed out when that is still `before`).
 */
export const gloveWaitLook = (
  before: MoveMode,
  after: MoveMode
): RecordedLook => {
  const first = gloveLook(before);
  const later = gloveLook(after);
  if (first.op !== "readSlots" || later.op !== "readSlots") {
    throw new Error("unreachable");
  }
  return {
    op: "readSlots",
    request: {
      ...GLOVE_REQUEST,
      until: {
        previous: first.result.slots,
        watch: [0],
        timeoutMs: GLOVE_SETTLE_MS,
      },
    },
    result: { ...later.result, timedOut: before === after },
  };
};

/** Salt, Pepper and Saffron use counts on the panel; null where none shows. */
export type PanelCounts = readonly [
  number | null,
  number | null,
  number | null,
];

/** The panel read: the use counts, and `bucks` standing for the bucks text's pixels. */
const panelRead = (
  counts: PanelCounts,
  bucks: number,
  timedOut = false
): SlotsRead => ({
  slots: [
    ...counts.map((n) =>
      n === null ? { ...slotRead(null), mask: 0 } : { ...slotRead(n), mask: n }
    ),
    ...BUCKS_TILES.map(() =>
      Object.assign(slotRead(null), { bright: 90, mask: bucks })
    ),
  ],
  timedOut,
});

/** The Shaker panel read once. */
export const panelLook = (counts: PanelCounts, bucks = 1): RecordedLook => ({
  op: "readSlots",
  request: shakerPanelRequest(),
  result: panelRead(counts, bucks),
});

/** The read after a Shaker click: waits on the count at `watch` (0 Salt, 1 Pepper, 2 Saffron). */
export const panelConfirmLook = (
  before: PanelCounts,
  watch: 0 | 1 | 2,
  after: PanelCounts,
  bucks: { before?: number; after?: number } = {}
): RecordedLook => ({
  op: "readSlots",
  request: {
    ...shakerPanelRequest(),
    until: {
      previous: panelRead(before, bucks.before ?? 1).slots,
      watch: [watch],
      timeoutMs: SHAKER_CONFIRM_MS,
    },
  },
  result: panelRead(
    after,
    bucks.after ?? bucks.before ?? 1,
    after[watch] === before[watch]
  ),
});

export const TIER_BUTTON: Point = { x: 197, y: 48 };

export const tiersLook = (on: boolean): RecordedLook => ({
  op: "look",
  targets: TIER_VISION,
  sightings: {
    tiersOn: on ? [sighting(TIER_BUTTON)] : [],
    tiersOff: on ? [] : [sighting(TIER_BUTTON)],
  },
});

/** The "LEVEL UP" badges on the Knowledge tab: `n` of them seen. */
export const badgeLook = (n: number): RecordedLook => ({
  op: "look",
  target: LEVEL_UP_BADGE,
  sightings: Array.from({ length: n }, (_, i) =>
    sighting({ x: 50 + 54 * i, y: 332 })
  ),
});

/** A plain Board read. */
export const boardLook = (rows: readonly string[]): RecordedLook => ({
  op: "readSlots",
  request: boardRequest(),
  result: slotsOf(rows),
});

/** A verify read: waits on `watch` to change from the `previous` Board. */
export const verifyLook = (
  previous: readonly string[],
  watch: number[],
  timeoutMs: number,
  rows: readonly string[],
  timedOut = false
): RecordedLook => ({
  op: "readSlots",
  request: {
    ...boardRequest(),
    until: { previous: slotsOf(previous).slots, watch, timeoutMs },
  },
  result: slotsOf(rows, timedOut),
});

/** A flame pixel of each Fire type as #208/#209 measured it; `-1` none (dark). */
const FLAME_HSV: Readonly<Record<number, Hsv>> = {
  [-1]: { h: 0, s: 0, v: 0 },
  0: { h: 14, s: 216, v: 239 },
  1: { h: 74, s: 212, v: 226 },
  2: { h: 106, s: 216, v: 239 },
  3: { h: 169, s: 185, v: 248 },
};

const flameReads = (fires: readonly number[]): SlotsRead => {
  const points = fireRequest([0]).positions.length;
  return {
    slots: fires.flatMap((type) =>
      Array.from({ length: points }, () => ({
        ...slotRead(null),
        hsv: FLAME_HSV[type]!,
      }))
    ),
    timedOut: false,
  };
};

/** The daily gift banner's points as read live (#244), and with no banner. */
const GIFT_BANNER_HSV = [
  { h: 23, s: 156, v: 255 },
  { h: 17, s: 181, v: 220 },
  { h: 162, s: 105, v: 208 },
  { h: 157, s: 110, v: 149 },
];

/**
 * The read of all 15 Fires (Save codes, `-1` none; missing columns are
 * green), and the daily gift banner when `giftBanner`.
 */
export const firesLook = (
  fires: readonly number[] = [],
  giftBanner = false
): RecordedLook => {
  const flames = flameReads(
    Array.from({ length: COLUMNS }, (_, c) => fires[c] ?? 1)
  );
  return {
    op: "readSlots",
    request: firesReadRequest(),
    result: {
      ...flames,
      slots: [
        ...flames.slots,
        ...GIFT_BANNER_HSV.map((hsv) => ({
          ...slotRead(null),
          ...(giftBanner ? { hsv } : {}),
        })),
      ],
    },
  };
};

/** The read of one column's Fire after a click on it. */
export const fireColumnLook = (column: number, type: number): RecordedLook => ({
  op: "readSlots",
  request: fireRequest([column]),
  result: flameReads([type]),
});

/** Where a click on column `c`'s Fire lands. */
export const firePointOf = (column: number): Point => firePoint(column);

/** The looks of a station already open on its SUSHI tab, no Lava message, MOVE off, Tier Vision on. */
export const readyLooks = (): RecordedLook[] => [
  lavaMessageLook(false),
  stationLook("sushi-tab"),
  tabLook("sushi"),
  gloveLook("off"),
  tiersLook(true),
];

/** Where a drag on Slot `at` grabs. */
export const slotPoint = (at: number): Point => slotPositions()[at]!;

/** The Lava message (#393) at the place soak 13 showed it, or not shown. */
export const lavaMessageLook = (shown: boolean): RecordedLook => ({
  op: "look",
  target: LAVA_MESSAGE,
  sightings: shown ? [sighting({ x: 552, y: 52 })] : [],
});

const looksForLavaMessage = (look: RecordedLook): boolean =>
  look.op === "look" && "target" in look && look.target === LAVA_MESSAGE;

/** A Recording of `steps`; a step that does not say so shows no Lava message. */
export const recording = (
  steps: RecordingStep[],
  saves?: RecordedSave[]
): Recording => ({
  version: 1,
  steps: steps.map((step) =>
    step.looks.some(looksForLavaMessage)
      ? step
      : { ...step, looks: [...step.looks, lavaMessageLook(false)] }
  ),
  ...(saves ? { saves } : {}),
});

export type SaveSpec = {
  /** The Board as `parseBoard` rows: the Save's Tiers and owned Slots. */
  rows: readonly string[];
  /** Upgrade levels by id (`Sushi[2]`). */
  upgrades?: Record<number, number>;
  /** Tiers made from Tier 1 (`Sushi[5]`). */
  highestTierEver?: number;
  /** The Cook tier the fuel bar shows; the Save holds one less (`Sushi[4][4]`). */
  cookTier?: number;
  /** `Sushi[4][0]`. */
  fuel?: number;
  /** `Sushi[3]`; all green when unset. */
  fires?: readonly number[];
  /** `Sushi[4][3]`. */
  bucks?: number;
  /** Salt, Pepper, Saffron uses (`Sushi[4][5..7]`). */
  shakers?: readonly [number, number, number];
  /** The best Combo (`Sushi[4][8]`). */
  bestCombo?: number;
  /** One character's Research level (`Lv0_0[20]`); none when unset. */
  research?: number;
  /** Knowledge EXP banked (`Sushi[6]`) and levels (`Sushi[7]`) by 1-based Tier. */
  knowledge?: {
    exp?: Record<number, number>;
    levels?: Record<number, number>;
  };
  receivedAt?: number;
};

/** Writes a Save holding this `Sushi` into `dir` and returns its recorded read. */
export const saveRead = (dir: string, spec: SaveSpec): RecordedSave => {
  const board = parseBoard(spec.rows);
  const owned = board.positions.filter((p) => p.kind === "slot").length;
  const upgrades = Array.from({ length: 50 }, (_, id) =>
    id === 0 ? owned - 10 : (spec.upgrades?.[id] ?? 0)
  );
  const sushi = [
    board.positions.map((p) =>
      p.kind === "slot" && typeof p.sushi === "number" ? p.sushi - 1 : -1
    ),
    board.positions.map((p) => (p.kind === "slot" ? p.plate : -1)),
    upgrades,
    Array.from({ length: COLUMNS }, (_, c) => spec.fires?.[c] ?? 1),
    [
      spec.fuel ?? 0,
      0,
      0,
      spec.bucks ?? 0,
      // The Save holds one less than the bar shows (cookTierOnBar).
      (spec.cookTier ?? 1) - 1,
      ...(spec.shakers ?? [0, 0, 0]),
      spec.bestCombo ?? 0,
    ],
    Array.from({ length: 100 }, (_, t) =>
      t < (spec.highestTierEver ?? 1) ? 0 : -1
    ),
    ...(spec.knowledge === undefined
      ? []
      : [
          Array.from(
            { length: 100 },
            (_, t) => spec.knowledge?.exp?.[t + 1] ?? 0
          ),
          Array.from(
            { length: 100 },
            (_, t) => spec.knowledge?.levels?.[t + 1] ?? 0
          ),
        ]),
  ];
  const file = join(dir, `save-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      data: {
        Sushi: JSON.stringify(sushi),
        ...(spec.research === undefined
          ? {}
          : {
              Lv0_0: JSON.stringify(
                Array.from({ length: 25 }, (_, i) =>
                  i === 20 ? spec.research : 0
                )
              ),
            }),
      },
    })
  );
  return {
    op: "latest",
    answer: {
      file,
      lastUpdated: null,
      receivedAt: spec.receivedAt ?? 1_000,
      fromCache: false,
    },
  };
};
