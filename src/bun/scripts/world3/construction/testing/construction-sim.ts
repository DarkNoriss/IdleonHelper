// A small stand-in for the game around the Construction screen: the bottom
// bar, the Codex, and the Buildings tab as the game's code answers clicks
// (#466). It draws nothing: it answers each read with what the Frames gave for
// that state. Time is virtual: only `wait` moves it.

import {
  BUILDINGS,
  nextLevelNeed,
  saltPrice,
} from "../../../../../shared/construction/buildings";
import type { RawJson } from "../../../../../types/raw-json";
import type {
  Point,
  ReadSlotsRequest,
  ReadTextRequest,
  SlotRead,
} from "../../../../game/game";
import { createFakeGame } from "../../../_shared/testing/fake-game";
import type { ModeDeps } from "../way-in";

export type Tower = {
  level: number;
  /** The level that is built: one more than `level` while it is Unpaid. */
  built: number;
  progress: number;
};

/** What the Cogs tab does while it is open (`cogs-sim.ts`). */
export type TabSim = {
  opened: () => void;
  nameOf: (point: Point) => string;
  act: (click: string) => void;
  /** Called with the time that went by. */
  tick: (ms: number) => void;
  /** Null for a read that is not of this tab. */
  read: (request: ReadSlotsRequest) => SlotRead[] | null;
  text: (request: ReadTextRequest) => string;
};

export type SimOptions = {
  cogsTab?: TabSim;
  towers: Tower[];
  /** The Building in each of the 8 Build slots; -1 for none. */
  slots: number[];
  /** Refinery salts 1 to 6. */
  salts: number[];
  highest: number[];
  trimmed: number;
  /** The daily gift waits: its bar takes the clicks around (190, 465). */
  giftBar?: boolean;
  /** What a Build slot gains an hour, and how many times faster a Trimmed one
   *  is. The game builds each second, and as a Building goes in. */
  builds?: { rate: number; trimmed: number };
  /** The price a panel shows, when that is not by the rules; null for one that
   *  does not read. */
  shownPrice?: (building: number, price: number) => number | null;
  /** What the app has as the latest Save; null for none. */
  save: RawJson | null;
  at?: "world" | "codex" | "construction";
  attacksOpen?: boolean;
  tab?: "buildings" | "cogs";
  bars?: boolean;
  /** Whether the game loses this click; `nth` counts those of that name. */
  loses?: (click: string, nth: number) => boolean;
  /** Called before a click counts, by its name. */
  onClick?: (click: string, sim: SimState) => void;
  /** Reads that something covers. */
  covered?: (read: string, sim: SimState) => boolean;
};

export type SimState = {
  at: "world" | "codex" | "construction";
  attacksOpen: boolean;
  isQuickRef: boolean;
  tab: "buildings" | "cogs";
  bars: boolean;
  selected: number;
  towers: Tower[];
  slots: number[];
  salts: number[];
  /** Every click by its name, the lost ones too. */
  clicks: string[];
  /** What the game took: "pay 11 to 173", "finish 11", "in 11 0", "out 11 0". */
  did: string[];
  /** Salts spent, by kind. */
  spent: number[];
};

const COLUMNS = 9;
const place = (building: number) => ({
  column: building % COLUMNS,
  row: Math.floor(building / COLUMNS),
});
const cornerOf = (building: number): Point => {
  const { column, row } = place(building);
  const x = 94 + 85 * column;
  return {
    x: column < 5 ? x : Math.max(9, Math.min(428, x - 443)),
    y: Math.max(97, Math.min(203, 45 + 104 * row)),
  };
};
const saltOf = (building: number) => BUILDINGS[building]!.salt - 1;
const near = (a: Point, b: Point, x = 12, y = 12): boolean =>
  Math.abs(a.x - b.x) <= x && Math.abs(a.y - b.y) <= y;

const CODEX: Point = { x: 714, y: 537 };
const ATTACKS: Point = { x: 508, y: 539 };
const QUICK_REF: Point = { x: 593, y: 132 };
const STORAGE: Point = { x: 563, y: 243 };
const EMPTY_SLOT = 971;

export const nothing: SlotRead = {
  value: null,
  best: 99,
  nextBest: 99,
  nearest: 0,
  hsv: { h: 0, s: 0, v: 0 },
  bright: 0,
  mask: 0,
};

/** Where the daily gift bar may take a click. */
export const isOnGift = (point: Point): boolean =>
  near(point, { x: 209, y: 480 }, 63, 40);

export const createConstructionSim = (options: SimOptions) => {
  const state: SimState = {
    at: options.at ?? "construction",
    attacksOpen: options.attacksOpen ?? false,
    isQuickRef: false,
    tab: options.tab ?? "buildings",
    bars: options.bars ?? true,
    selected: -1,
    towers: structuredClone(options.towers),
    slots: [...options.slots],
    salts: [...options.salts],
    clicks: [],
    did: [],
    spent: [0, 0, 0, 0, 0, 0],
  };
  let clock = 1_800_000_000_000;
  const logs: string[] = [];
  const isCovered = (read: string) => options.covered?.(read, state) ?? false;
  /** The Cogs tab, while it is open. */
  const cogsTab = () =>
    state.at === "construction" && state.tab === "cogs"
      ? options.cogsTab
      : undefined;
  const isOnBuildings = () =>
    state.at === "construction" && state.tab === "buildings";

  // ── The game's rules ─────────────────────────────────────────────────────

  const need = (building: number) =>
    nextLevelNeed(building, state.towers[building]!.level);
  const isFull = (building: number) =>
    state.towers[building]!.progress >= need(building);
  const isUnpaid = (building: number) =>
    state.towers[building]!.built > state.towers[building]!.level;
  const isHighest = (building: number) =>
    state.towers[building]!.level >= options.highest[building]!;
  const price = (building: number) =>
    saltPrice(building, state.towers[building]!.level, state.towers[5]!.level);
  const isPayable = (building: number) =>
    state.salts[saltOf(building)]! >= price(building);

  const takeOut = (building: number) => {
    const slot = state.slots.indexOf(building);
    state.slots[slot] = -1;
    return slot;
  };
  /** A second of building, also past the need. */
  const build = (slot: number) => {
    const { rate, trimmed } = options.builds ?? { rate: 0, trimmed: 1 };
    const building = state.slots[slot]!;
    if (building !== -1) {
      state.towers[building]!.progress +=
        (rate / 3600) * (slot < options.trimmed ? trimmed : 1);
    }
  };
  let sinceBuild = 0;
  const buildFor = (ms: number) => {
    for (sinceBuild += ms; sinceBuild >= 1000; sinceBuild -= 1000) {
      state.slots.forEach((_, slot) => build(slot));
    }
  };

  const pressButton = (building: number) => {
    const tower = state.towers[building]!;
    if (isUnpaid(building)) {
      if (isPayable(building)) {
        const cost = price(building);
        state.salts[saltOf(building)]! -= cost;
        state.spent[saltOf(building)]! += cost;
        tower.level++;
        state.did.push(`pay ${building} to ${tower.level}`);
      }
    } else if (isHighest(building)) {
      // Nothing.
    } else if (isFull(building)) {
      tower.built++;
      tower.progress = 0;
      if (state.slots.includes(building)) {
        takeOut(building);
      }
      state.did.push(`finish ${building}`);
    } else if (state.slots.includes(building)) {
      state.did.push(`out ${building} ${takeOut(building)}`);
    } else {
      const slot = state.slots.indexOf(-1);
      if (slot !== -1) {
        state.slots[slot] = building;
        state.did.push(`in ${building} ${slot}`);
        build(slot);
      }
    }
  };
  const canSelect = (building: number) =>
    building % COLUMNS === 0 ||
    state.towers[building]!.level > 0 ||
    state.towers[building - 1]!.level > 0;

  // ── Clicks ───────────────────────────────────────────────────────────────

  const nameOf = (point: Point): string => {
    if (options.giftBar && isOnGift(point)) {
      return "gift";
    }
    if (state.at !== "construction" || point.y > 505) {
      if (near(point, ATTACKS)) {
        return "attacks";
      }
      if (near(point, CODEX)) {
        return "codex";
      }
      if (near(point, QUICK_REF)) {
        return "quick ref";
      }
      return near(point, { x: 777, y: 316 }) ? "construction" : "other";
    }
    if (near(point, { x: 732, y: 67 })) {
      return "close";
    }
    if (near(point, { x: 45, y: 67 })) {
      return "tab buildings";
    }
    if (near(point, { x: 130, y: 67 })) {
      return "tab cogs";
    }
    const tab = cogsTab();
    if (tab !== undefined) {
      return tab.nameOf(point);
    }
    if (near(point, { x: 637, y: 60 })) {
      return "bars";
    }
    if (state.selected !== -1) {
      const corner = cornerOf(state.selected);
      const x = point.x - corner.x;
      const y = point.y - corner.y;
      if (x >= 239 && x <= 339 && y >= 42 && y <= 79) {
        return `button ${state.selected}`;
      }
      if (x >= 0 && x <= 358 && y >= 0 && y <= 212) {
        return "panel";
      }
    }
    const slot = state.slots.findIndex((_, i) =>
      near(point, { x: 198 + 75 * i, y: 455 }, 30, 30)
    );
    if (slot !== -1) {
      return `slot ${slot}`;
    }
    const building = BUILDINGS.findIndex((_, i) =>
      near(
        point,
        { x: 51 + 85 * place(i).column, y: 146 + 104 * place(i).row },
        38,
        45
      )
    );
    return building === -1 ? "other" : `building ${building}`;
  };

  const act = (click: string) => {
    const [what, of] = click.split(" ") as [string, string | undefined];
    const tab = cogsTab();
    if (tab !== undefined && what !== "close" && what !== "tab") {
      tab.act(click);
      return;
    }
    switch (what) {
      case "attacks":
        state.attacksOpen = !state.attacksOpen;
        return;
      case "codex":
        if (!state.attacksOpen) {
          state.at = state.at === "codex" ? "world" : "codex";
          state.isQuickRef = false;
        }
        return;
      case "quick":
        state.isQuickRef = state.at === "codex";
        return;
      case "construction":
        if (state.at === "codex" && state.isQuickRef) {
          state.at = "construction";
          state.tab = options.tab ?? "buildings";
          cogsTab()?.opened();
        }
        return;
      case "close":
        state.at = "world";
        state.selected = -1;
        return;
      case "tab":
        state.tab = of as SimState["tab"];
        state.selected = -1;
        cogsTab()?.opened();
        return;
      case "bars":
        state.bars = !state.bars;
        return;
      case "building": {
        const building = Number(of);
        if (canSelect(building)) {
          state.selected = state.selected === building ? -1 : building;
        }
        return;
      }
      case "slot": {
        const building = state.slots[Number(of)]!;
        if (building !== -1 && building === state.selected) {
          takeOut(building);
          state.did.push(`out ${building} ${of}`);
          state.selected = -1;
        } else {
          state.selected = building;
        }
        return;
      }
      case "button":
        pressButton(Number(of));
    }
  };

  // ── Reads ────────────────────────────────────────────────────────────────

  const tabReads = (): SlotRead[] => {
    if (isCovered("tab") || state.at !== "construction") {
      return [
        { ...nothing, bright: 64 },
        { ...nothing, bright: 397 },
      ];
    }
    const isBuildings = state.tab === "buildings";
    return [
      { ...nothing, bright: isBuildings ? 182 : 0 },
      { ...nothing, bright: isBuildings ? 0 : 171 },
    ];
  };
  const buttonMask = (building: number): number => {
    if (isUnpaid(building)) {
      return isPayable(building) ? 737_188_061 : 135_694_296;
    }
    if (isHighest(building)) {
      return 35_682_470;
    }
    return state.slots.includes(building) && !isFull(building)
      ? -1_171_967_956
      : 837_241_611;
  };
  /** Without the bars, or behind a panel, no mark is there. */
  const mark = (building: number, read: () => SlotRead): SlotRead =>
    isOnBuildings() &&
    state.bars &&
    state.selected === -1 &&
    state.towers[building]!.level > 0
      ? read()
      : nothing;

  const answer = (request: ReadSlotsRequest): SlotRead[] => {
    const { positions, region } = request;
    const seenThere = cogsTab()?.read(request) ?? null;
    if (seenThere !== null) {
      return seenThere;
    }
    const each = (read: (i: number) => SlotRead) =>
      positions.map((_, i) => read(i));
    switch (`${region.width}x${region.height}`) {
      case "44x12":
        return tabReads();
      case "40x16":
        return each(() => ({
          ...nothing,
          bright: isCovered("bars") ? 60 : state.bars ? 165 : 8,
        }));
      case "7x6":
        return each((i) =>
          mark(i, () => ({
            ...nothing,
            mask: isUnpaid(i)
              ? 12
              : isHighest(i)
                ? -534_520_671
                : 2_095_896_998,
          }))
        );
      case "28x10":
        return each((i) =>
          mark(i, () => ({
            ...nothing,
            mask: !isUnpaid(i) && isFull(i) ? -831_806_550 : 34,
          }))
        );
      case "20x5":
        return each((i) =>
          mark(i, () => ({
            ...nothing,
            mask: isUnpaid(i) ? -80_827_820 : 56,
            hsv: { h: 60, s: isPayable(i) ? 122 : 0, v: 255 },
          }))
        );
      case "34x34":
        return each((i) => {
          const isTrimmed = i < options.trimmed;
          return {
            ...nothing,
            bright: state.slots[i] === -1 ? (isTrimmed ? EMPTY_SLOT : 0) : 500,
            hsv: isTrimmed
              ? { h: 23, s: 140, v: 246 }
              : { h: 13, s: 156, v: 88 },
          };
        });
      case "4x4":
        // Trash, which is off; the Cogs tab of `cogs-sim.ts` answers itself.
        return each((i) => ({
          ...nothing,
          bright: i === 0 && !isCovered("switch trash") ? 16 : 0,
        }));
      case "2x2":
        return each((i) => ({
          ...nothing,
          // Two points of its orange and two of its pink.
          hsv: options.giftBar
            ? { h: i < 2 ? 20 : 160, s: i < 2 ? 180 : 110, v: 230 }
            : nothing.hsv,
        }));
      case "12x8":
        return each((i) => ({
          ...nothing,
          mask:
            isOnBuildings() && state.selected === i && !isCovered("panel")
              ? -988_048_114
              : 78,
        }));
      case "76x14":
        return each(() => ({
          ...nothing,
          mask: state.selected === -1 ? 9 : buttonMask(state.selected),
        }));
      default:
        throw new Error(`no answer for ${region.width}x${region.height}`);
    }
  };

  const seen = (image: string): Point[] => {
    const isOnCodex = state.at === "codex";
    switch (image) {
      case "ui/codex":
        return state.attacksOpen ? [] : [CODEX];
      case "ui/attacks/attacks":
        return isCovered("bottom bar") ? [] : [ATTACKS];
      case "ui/codex/quik-ref":
        return isOnCodex ? [QUICK_REF] : [];
      case "ui/codex/quik-ref/storage/storage":
        return isOnCodex && state.isQuickRef ? [STORAGE] : [];
      default:
        return [];
    }
  };

  const fake = createFakeGame(
    ({ image }) =>
      image === "ui/codex" && isCovered("bottom bar") ? [] : seen(image),
    (request) => ({ slots: answer(request), timedOut: false }),
    (request) => {
      const tab = cogsTab();
      if (tab !== undefined) {
        return { text: tab.text(request), places: [] };
      }
      if (state.selected === -1) {
        return { text: "", places: [] };
      }
      if (request.region.height === 10) {
        const { selected } = state;
        const asks = price(selected);
        const shown = options.shownPrice
          ? options.shownPrice(selected, asks)
          : asks;
        const isPrice =
          isUnpaid(selected) && request.region.y === cornerOf(selected).y + 60;
        return { text: isPrice ? `?${shown ?? "?"}` : "?", places: [] };
      }
      const name = BUILDINGS[state.selected]!.name.replaceAll(
        " ",
        ""
      ).replaceAll("j", "i");
      const level = String(state.towers[state.selected]!.level);
      return {
        text: `${name}Lv,${level}?${options.highest[state.selected]}`.replaceAll(
          "0",
          "O"
        ),
        places: [],
      };
    }
  );
  const deps: ModeDeps = {
    game: {
      ...fake.game,
      click: async (point) => {
        const click = nameOf(point);
        options.onClick?.(click, state);
        state.clicks.push(click);
        const nth = state.clicks.filter((one) => one === click).length;
        if (!options.loses?.(click, nth)) {
          act(click);
        }
      },
    },
    save: {
      latest: () =>
        options.save === null
          ? null
          : ({
              save: options.save,
              receivedAt: clock,
              fromCache: false,
            } as never),
      waitForNewer: async () => null,
    },
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    wait: async (ms) => {
      clock += ms;
      buildFor(ms);
      cogsTab()?.tick(ms);
    },
    now: () => clock,
    closeMessage: async () => {
      state.clicks.push("lava");
    },
    closePanels: async () => {
      state.clicks.push("close panels");
      state.at = "world";
    },
  };
  return { deps, state, logs };
};
