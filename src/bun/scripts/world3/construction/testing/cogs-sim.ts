// The Cogs tab of the simulated Construction screen, as the game's code
// answers clicks (#466): its switches, the locked Cog slots and the Flags.

import { cogSlotPrice } from "../../../../../shared/construction/cog-slots";
import { SPARE_FROM } from "../../../../../shared/construction/rules";
import type { RawJson } from "../../../../../types/raw-json";
import type { Point, ReadSlotsRequest, SlotRead } from "../../../../game/game";
import { NUMBER_MODES } from "../cog-numbers";
import type { SpareSeen } from "../construction-screen";
import {
  createConstructionSim,
  isOnGift,
  nothing,
  type SimOptions,
  type SimState,
  type TabSim,
} from "./construction-sim";
import { createLaidCogs, type LaidOptions } from "./laid-cogs";

type SwitchName = "shelf" | "placeFlags" | "trash";

export type CogsState = {
  switches: Record<SwitchName, boolean>;
  /** What is in each locked Cog slot; the others are open. */
  locked: Map<number, number>;
  /** The Cog slots with a Flag. */
  flags: Set<number>;
  /** The Cog slot with the box over it. */
  selected: number | null;
  /** The page of the Spare places in view, from 1. */
  page: number;
  /** All 120 Spare places. */
  spares: SpareSeen[];
  /** Cogs that wait at each maker. */
  waiting: number[];
  jewelCogsLeft: number;
  /** 0 to 3: none, build, Flaggy, EXP. */
  display: number;
  /** What the game took: "flag on 3", "flag off 3", "open 3", "jewel to 7",
   *  "cog of 3 to 7", "drag 3 to 110", "trash 110", "trash all" for a click on
   *  a page's arrow with trash on, "trash all 15" for one on the red button. */
  did: string[];
};

export type CogsOptions = {
  locked?: Record<number, number>;
  flags?: number[];
  switches?: Partial<Record<SwitchName, boolean>>;
  page?: number;
  /** The free Spare places; Cogs lie on the others. */
  free?: number[];
  /** How many Spare places the account has. */
  places?: number;
  waiting?: number[];
  jewelCogsLeft?: number;
  /** The Ulti Cogs that wait again a second after a Jewel Cog. */
  refill?: number;
  /** Where every Cog lies, for the drags. */
  laid?: LaidOptions;
  display?: number;
  /** What becomes of this drag; it lands unless said. */
  drags?: (
    nth: number,
    cogs: CogsState,
    points: { from: Point; to: Point }
  ) => "lands" | "lost" | "elsewhere";
  /** When the pages turn that a click on an arrow turns, in ms after it: one
   *  at once unless said. The game turns two when its timer runs while the
   *  button is down (ADR 0084). */
  turns?: (nth: number, cogs: CogsState) => number[];
  /** How long each read takes; no time unless said. */
  frameMs?: number;
  /** A lost drag acts as a click on its end: that Cog's box opens beside it. */
  boxes?: boolean;
  /** What a collected Cog looks like; a plain Cog unless said. */
  looks?: "cog" | "other";
  /** The Buildings tab beside it; an empty one unless said. */
  buildings?: Pick<
    SimOptions,
    "towers" | "slots" | "salts" | "highest" | "trimmed"
  >;
  giftBar?: boolean;
  save: RawJson | null;
  at?: SimState["at"];
  tab?: SimState["tab"];
  loses?: (click: string, nth: number) => boolean;
  onClick?: (click: string, cogs: CogsState) => void;
  /** Reads that something covers: "slot 3", "count", "switch trash". */
  covered?: (read: string, cogs: CogsState) => boolean;
};

/** The red "Trash all 15 Cogs above" button, which shows while trash is on
 *  (live Frame, 2026-12-24). */
const isOnTrashAll = ({ x, y }: Point): boolean =>
  x >= 7 && x <= 131 && y >= 363 && y <= 397;

const PAGE_MASKS = [
  -521_426_891, -365_442_958, -580_209_319, 1_206_706_947, 694_080_162,
  1_006_285_402, 526_214_108, 1_219_693_743,
];
const PICTURES: Record<SpareSeen, { bright: number; mask: number }> = {
  empty: { bright: 0, mask: 0 },
  cog: { bright: 294, mask: 477_881_576 },
  jewel: { bright: 432, mask: 1_147_772_989 },
  small: { bright: 120, mask: -546_796_951 },
  other: { bright: 300, mask: 77 },
};
const SPARES = Array.from({ length: 120 }, (_, spare) => spare);

const FLAGS = 4;
/** The game looks for full Flags only so often. */
const LOOKS_MS = 1000;
const SLOTS = Array.from({ length: 120 }, (_, slot) => slot);

const tileOf = (slot: number): Point & { size: number } =>
  slot < 96
    ? {
        x: 188 + 47 * (slot % 12),
        y: 108 + 47 * Math.floor(slot / 12),
        size: 42,
      }
    : {
        x: slot < 108 ? 157 : 749,
        y: 96 + 33 * ((slot - 96) % 12),
        size: 30,
      };
const slotAt = ({ x, y }: Point): number | undefined =>
  SLOTS.find((slot) => {
    const tile = tileOf(slot);
    return (
      x >= tile.x &&
      x < tile.x + tile.size &&
      y >= tile.y &&
      y < tile.y + tile.size
    );
  });

const SWITCH_X: Record<SwitchName, { off: number; on: number }> = {
  shelf: { off: 312, on: 332 },
  placeFlags: { off: 560, on: 579 },
  trash: { off: 653, on: 672 },
};
const NAMES = Object.keys(SWITCH_X) as SwitchName[];

/** By the strip's height in the tile; seen on Frames. */
const CENTRES: Record<string, Record<number, number>> = {
  "board locked": { 6: 1_380_593_621, 15: -730_277_430, 28: -1_703_704_467 },
  "board flag": { 6: -1_987_322_594, 15: 278_161_368, 28: 736_550_255 },
  "side locked": { 4: -268_298_024, 26: -1_133_896_249 },
  "side flag": { 4: -1_685_094_191, 26: 946_827_272 },
};
const EDGES: Record<string, Record<number, number>> = {
  board: { 6: 817_000_536, 15: 640_321_049 },
  side: { 4: -585_536_306, 26: -740_664_326 },
};

export const createCogsSim = (options: CogsOptions) => {
  const cogs: CogsState = {
    switches: {
      shelf: false,
      placeFlags: false,
      trash: false,
      ...options.switches,
    },
    locked: new Map(
      Object.entries(options.locked ?? {}).map(([slot, filled]) => [
        Number(slot),
        filled,
      ])
    ),
    flags: new Set(options.flags),
    selected: null,
    page: options.page ?? 1,
    spares: SPARES.map((spare) =>
      // Where they lie, `laid` says; these are what comes on top.
      options.laid || options.free?.includes(spare) ? "empty" : "cog"
    ),
    waiting: [...(options.waiting ?? [0, 0, 0, 0])],
    jewelCogsLeft: options.jewelCogsLeft ?? 0,
    display: options.display ?? 0,
    did: [],
  };
  const laid = options.laid ? createLaidCogs(options.laid) : null;
  const spareSeen = (spare: number): SpareSeen => {
    const cog = laid?.cogAt(SPARE_FROM + spare) ?? null;
    return cog === null
      ? cogs.spares[spare]!
      : cog.kind === "jewel" || cog.kind === "small"
        ? cog.kind
        : "cog";
  };
  const view = () => ({
    shelf: cogs.switches.shelf,
    page: cogs.page,
    printsBuild: cogs.display === 1,
  });
  let openFor = 0;
  let arrows = 0;
  /** Pages still to turn. */
  let turning: { inMs: number; by: number }[] = [];
  const turnPages = (ms: number) => {
    for (const turn of turning) {
      turn.inMs -= ms;
      if (turn.inMs <= 0) {
        cogs.page = Math.min(8, Math.max(1, cogs.page + turn.by));
      }
    }
    turning = turning.filter(({ inMs }) => inMs > 0);
  };
  /** Where a Cog's box is open: right of this point. */
  let boxAt: Point | null = null;
  const isUnderBox = ({ x, y }: Point): boolean =>
    boxAt !== null &&
    x > boxAt.x + 20 &&
    x < boxAt.x + 230 &&
    y > boxAt.y - 27 &&
    y < boxAt.y + 90;
  const isCovered = (read: string) => options.covered?.(read, cogs) ?? false;

  const clickSlot = (slot: number) => {
    if (!cogs.switches.placeFlags || !cogs.locked.has(slot)) {
      return;
    }
    if (!cogs.flags.has(slot)) {
      if (cogs.flags.size < FLAGS) {
        cogs.flags.add(slot);
        cogs.did.push(`flag on ${slot}`);
      }
    } else if (cogs.selected === slot) {
      cogs.flags.delete(slot);
      cogs.did.push(`flag off ${slot}`);
    }
    cogs.selected = slot;
  };

  let refillIn = 0;
  const collect = (maker: number) => {
    const spare = SPARES.findIndex(
      (i) => spareSeen(i) === "empty" && i < (options.places ?? 120)
    );
    if (!cogs.switches.shelf || cogs.waiting[maker] === 0 || spare === -1) {
      return;
    }
    if (maker === 3 && cogs.waiting[3]! >= 6 && cogs.jewelCogsLeft > 0) {
      cogs.jewelCogsLeft--;
      cogs.waiting[3] = 0;
      refillIn = 1000;
      cogs.spares[spare] = options.looks === "other" ? "other" : "jewel";
      cogs.did.push(`jewel to ${spare}`);
      return;
    }
    cogs.waiting[maker]!--;
    cogs.spares[spare] = options.looks ?? "cog";
    cogs.did.push(`cog of ${maker} to ${spare}`);
  };

  const readSlot = (point: Point, region: "24x6" | "4x6"): SlotRead => {
    const slot = slotAt(point);
    if (slot === undefined || isCovered(`slot ${slot}`)) {
      return nothing;
    }
    const kind = slot < 96 ? "board" : "side";
    const height = point.y - tileOf(slot).y;
    const isLocked = cogs.locked.has(slot);
    const masks =
      region === "4x6"
        ? isLocked
          ? {}
          : EDGES[kind]!
        : isLocked
          ? CENTRES[`${kind} ${cogs.flags.has(slot) ? "flag" : "locked"}`]!
          : {};
    return { ...nothing, mask: (masks as Record<number, number>)[height] ?? 7 };
  };

  const cogsTab: TabSim = {
    opened: () => {
      openFor = 0;
      boxAt = null;
      cogs.selected = null;
      cogs.switches = { shelf: false, placeFlags: false, trash: false };
    },
    tick: (ms) => {
      openFor += ms;
      turnPages(ms);
      if (refillIn > 0) {
        refillIn -= ms;
        if (refillIn <= 0) {
          cogs.waiting[3] = options.refill ?? 0;
        }
      }
      if (openFor >= LOOKS_MS) {
        for (const slot of cogs.flags) {
          if (cogs.locked.get(slot)! >= cogSlotPrice(slot)) {
            cogs.flags.delete(slot);
            cogs.locked.delete(slot);
            cogs.did.push(`open ${slot}`);
          }
        }
      }
    },
    nameOf: (point) => {
      const { x, y } = point;
      if (cogs.switches.trash && isOnTrashAll(point)) {
        return "trash all 15";
      }
      if (y >= 50 && y <= 84) {
        if (x >= 265 && x <= 346) {
          return "switch shelf";
        }
        if (x > 346 && x <= 397) {
          return "display";
        }
        if (x >= 402 && x <= 600) {
          return "switch placeFlags";
        }
        if (x >= 614 && x <= 686) {
          return "switch trash";
        }
        return x >= 174 && x <= 250 ? "neutral" : "other";
      }
      if (y >= 335 && y <= 365) {
        if (x >= 20 && x <= 50) {
          return "page back";
        }
        if (x >= 91 && x <= 121) {
          return "page on";
        }
      }
      if (cogs.switches.shelf && x >= 156 && x <= 326) {
        const maker = Math.floor((y - 113) / 95);
        return x >= 256 && y >= 113 + 95 * maker && y < 145 + 95 * maker
          ? `collect ${maker}`
          : "shelf";
      }
      if (cogs.switches.trash && laid !== null) {
        return `point ${x} ${y}`;
      }
      const slot = slotAt(point);
      return slot === undefined ? "other" : `slot ${slot}`;
    },
    act: (click) => {
      boxAt = null;
      const [what, of] = click.split(" ") as [string, string | undefined];
      if (what === "trash") {
        cogs.did.push(click);
        return;
      }
      if (what === "point") {
        const [, x, y] = click.split(" ").map(Number);
        const place = laid?.trashAt({ x: x!, y: y! }, view()) ?? null;
        cogs.did.push(place === null ? "trash of nothing" : `trash ${place}`);
        return;
      }
      if (what === "slot") {
        clickSlot(Number(of));
        return;
      }
      cogs.selected = null;
      if (what === "display") {
        cogs.display = (cogs.display + 1) % 4;
      }
      if (what === "page") {
        if (cogs.switches.trash) {
          cogs.did.push("trash all");
        }
        arrows++;
        const by = of === "on" ? 1 : -1;
        for (const inMs of options.turns?.(arrows, cogs) ?? [0]) {
          turning.push({ inMs, by });
        }
        turnPages(0);
      }
      if (what === "collect") {
        collect(Number(of));
      }
      if (what === "switch") {
        cogs.switches[of as SwitchName] = !cogs.switches[of as SwitchName];
      }
    },
    read: ({ positions, region }: ReadSlotsRequest) => {
      switch (`${region.width}x${region.height}`) {
        case "4x4":
          return positions.map(({ x }) => {
            const name = NAMES.find((one) =>
              Object.values(SWITCH_X[one]).includes(x)
            )!;
            const isOn = SWITCH_X[name].on === x;
            const isLit =
              isOn === cogs.switches[name] && !isCovered(`switch ${name}`);
            return { ...nothing, bright: isLit ? 16 : 0 };
          });
        case "24x6":
          return positions.map((point) => readSlot(point, "24x6"));
        case "4x6":
          return positions.map((point) => readSlot(point, "4x6"));
        case "40x14":
          return positions.map(() => ({
            ...nothing,
            bright: [0, 136, 180, 101][cogs.display]!,
          }));
        case "34x6":
          return positions.map((point) =>
            isUnderBox(point)
              ? { ...nothing, bright: 9, mask: 99 }
              : (laid?.strip(point, view()) ?? nothing)
          );
        case "16x16":
          return positions.map((point) => ({
            ...nothing,
            mask:
              isCovered("page") || isUnderBox(point)
                ? 3
                : PAGE_MASKS[cogs.page - 1]!,
          }));
        case "34x24":
          return positions.map((_, i) => {
            const spare = (cogs.page - 1) * 15 + i;
            const seen = isCovered(`spare ${spare}`)
              ? "other"
              : spareSeen(spare);
            return { ...nothing, ...PICTURES[seen] };
          });
        case "44x14":
          return positions.map(({ y }) => {
            const maker = (y - 129) / 95;
            const isNone =
              cogs.switches.shelf &&
              cogs.waiting[maker] === 0 &&
              !isCovered(`waiting ${maker}`);
            return { ...nothing, mask: isNone ? 1_076_685_433 : 4 };
          });
        case "44x10": {
          const { selected } = cogs;
          if (selected === null) {
            return positions.map(() => nothing);
          }
          const at =
            selected < 96
              ? { x: tileOf(selected).x - 9, y: tileOf(selected).y - 31 }
              : {
                  x: selected < 108 ? 147 : 705,
                  y: 65 + 33 * ((selected - 96) % 12),
                };
          return positions.map(({ x, y }) => ({
            ...nothing,
            mask: x === at.x && y === at.y ? 1_231_242_911 : 5,
          }));
        }
        default:
          return null;
      }
    },
    text: ({ region }) => {
      if (region.width === 1) {
        const mode = ([null, ...NUMBER_MODES] as const)[cogs.display]!;
        return mode === null || isCovered(`number ${mode}`)
          ? ""
          : (laid?.letter(region, cogs.page, mode) ?? "");
      }
      if (region.y === 52) {
        return isCovered("count")
          ? ""
          : `FlagsPlaced??${cogs.flags.size === 0 ? "O" : cogs.flags.size}?4`;
      }
      const total = laid?.total(region.y) ?? null;
      if (total !== null) {
        return isCovered("totals") ? "" : total;
      }
      const maker = (region.y - 110) / 95;
      const waiting = cogs.waiting[maker];
      return cogs.switches.shelf && waiting && !isCovered(`waiting ${maker}`)
        ? `${maker === 3 ? "?" : ""}${waiting}?E?T`
        : "";
    },
  };

  const { deps, state, logs } = createConstructionSim({
    towers: [],
    slots: Array.from({ length: 8 }, () => -1),
    salts: [0, 0, 0, 0, 0, 0],
    highest: [],
    trimmed: 0,
    ...options.buildings,
    save: options.save,
    at: options.at,
    tab: options.tab ?? "cogs",
    loses: options.loses,
    giftBar: options.giftBar,
    onClick: (click) => options.onClick?.(click, cogs),
    cogsTab,
  });
  let dragged = 0;
  const { readSlots, readText, readTexts } = deps.game;
  const { frameMs } = options;
  deps.game = {
    ...deps.game,
    ...(frameMs !== undefined && {
      readSlots: async (...args) => {
        const seen = await readSlots(...args);
        await deps.wait(frameMs);
        return seen;
      },
      readText: async (...args) => {
        const seen = await readText(...args);
        await deps.wait(frameMs);
        return seen;
      },
      readTexts: async (...args) => {
        const seen = await readTexts(...args);
        await deps.wait(frameMs);
        return seen;
      },
    }),
    drag: async (from, to) => {
      dragged++;
      if (options.giftBar && (isOnGift(from) || isOnGift(to))) {
        state.clicks.push("gift");
      }
      const end = options.drags?.(dragged, cogs, { from, to }) ?? "lands";
      boxAt = end === "lost" && options.boxes ? to : null;
      if (end === "lost" || state.at !== "construction") {
        return;
      }
      if (cogs.switches.trash) {
        cogs.did.push("dragged with trash on");
      }
      const goal = end === "lands" ? to : { x: to.x + 47, y: to.y };
      const places = laid?.drag(from, goal, view()) ?? null;
      cogs.did.push(
        places === null ? "drag of nothing" : `drag ${places.join(" to ")}`
      );
    },
  };
  return { deps, screen: state, cogs, laid, logs };
};
