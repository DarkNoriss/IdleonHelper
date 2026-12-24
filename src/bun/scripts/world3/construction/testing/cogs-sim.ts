// The Cogs tab of the simulated Construction screen, as the game's code
// answers clicks (#466): its switches, the locked Cog slots and the Flags.

import { cogSlotPrice } from "../../../../../shared/construction/cog-slots";
import type { RawJson } from "../../../../../types/raw-json";
import type { Point, ReadSlotsRequest, SlotRead } from "../../../../game/game";
import {
  createConstructionSim,
  nothing,
  type SimState,
  type TabSim,
} from "./construction-sim";

type SwitchName = "shelf" | "placeFlags" | "trash";

export type CogsState = {
  switches: Record<SwitchName, boolean>;
  /** What is in each locked Cog slot; the others are open. */
  locked: Map<number, number>;
  /** The Cog slots with a Flag. */
  flags: Set<number>;
  /** The Cog slot with the box over it. */
  selected: number | null;
  /** What the game took: "flag on 3", "flag off 3", "open 3". */
  did: string[];
};

export type CogsOptions = {
  locked?: Record<number, number>;
  flags?: number[];
  switches?: Partial<Record<SwitchName, boolean>>;
  save: RawJson | null;
  at?: SimState["at"];
  tab?: SimState["tab"];
  loses?: (click: string, nth: number) => boolean;
  onClick?: (click: string, cogs: CogsState) => void;
  /** Reads that something covers: "slot 3", "count", "switch trash". */
  covered?: (read: string, cogs: CogsState) => boolean;
};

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
    did: [],
  };
  let openFor = 0;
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
      cogs.selected = null;
      cogs.switches = { shelf: false, placeFlags: false, trash: false };
    },
    tick: (ms) => {
      openFor += ms;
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
      if (y >= 50 && y <= 84) {
        if (x >= 265 && x <= 346) {
          return "switch shelf";
        }
        if (x >= 402 && x <= 600) {
          return "switch placeFlags";
        }
        if (x >= 614 && x <= 686) {
          return "switch trash";
        }
        return x >= 174 && x <= 250 ? "neutral" : "other";
      }
      const slot = slotAt(point);
      return slot === undefined ? "other" : `slot ${slot}`;
    },
    act: (click) => {
      const [what, of] = click.split(" ") as [string, string | undefined];
      if (what === "slot") {
        clickSlot(Number(of));
        return;
      }
      cogs.selected = null;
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
    text: ({ region }) =>
      region.y === 52 && !isCovered("count")
        ? `FlagsPlaced??${cogs.flags.size === 0 ? "O" : cogs.flags.size}?4`
        : "",
  };

  const { deps, state, logs } = createConstructionSim({
    towers: [],
    slots: Array.from({ length: 8 }, () => -1),
    salts: [0, 0, 0, 0, 0, 0],
    highest: [],
    trimmed: 0,
    save: options.save,
    at: options.at,
    tab: options.tab ?? "cogs",
    loses: options.loses,
    onClick: (click) => options.onClick?.(click, cogs),
    cogsTab,
  });
  return { deps, screen: state, cogs, logs };
};
