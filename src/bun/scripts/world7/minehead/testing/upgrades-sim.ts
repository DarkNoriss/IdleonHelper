// The Minehead screen's Upgrades tab for the `buy` mode's tests, on top of the
// Observation trip's stand-in for the game: the town, the tabs, the scroll bar
// and the rows as the game's code has them (docs/game-data/minehead.md). It
// loses and delays clicks as told. Time is virtual: only `wait` moves it.

import { baseDamageWith, upgradeCost } from "@/shared/minehead/rules";
import { UPGRADES } from "@/shared/minehead/tables";
import type { MineheadSave } from "@/types/minehead";
import type { RawJson } from "@/types/raw-json";
import type {
  Hsv,
  Point,
  ReadTextRequest,
  Target,
  TextRead,
} from "../../../../game/game";
import { namedTargets, perTarget } from "../../../../game/game";
import { createCancellationToken } from "../../../../utils/cancellation-token";
import { STATION_LABEL } from "../../../game-nav/world-7-town";
import { createSim } from "../../research/testing/game-sim";
import { BUTTON_FROM_LABEL, CLOSE_POINT } from "../opponent-tab";
import {
  BASE_DAMAGE_LINE,
  CURRENCY_LINE,
  LIVES_LINE,
  TAB_POINTS,
} from "../tab-numbers";
import {
  buttonCorner,
  buyPoint,
  LAST_FIRST,
  ROWS,
  scrollPoint,
  UPGRADE_BUTTON,
} from "../upgrades-tab";

const TOWN = 300;
const LABEL: Point = { x: 500, y: 300 };
/** The Minehead Doubler switch: no click may ever go there. */
const SWITCH = { left: 13, right: 104, top: 247, bottom: 279 };

/** What becomes of a click on a button: it is lost, or lands this much later. */
export type BuyFault = "lost" | number;

export type UpgradesSimOptions = {
  account: MineheadSave;
  currency: number;
  save: (levels: readonly (number | null)[], map: number) => RawJson;
  map?: number;
  /** By the number of the click on a row's button, from 1. */
  fault?: (click: number) => BuyFault | undefined;
  /** Mine Currency per hour; null: it does not read. */
  perHour?: number | null;
  /** The game's server value in the costs. */
  serverCost?: number;
  /** What each click takes off the currency; the cost by default. */
  takes?: (cost: number) => number;
  /** Clicks on the scroll bar and on tabs that do nothing, the first ones. */
  lostOthers?: number;
  /** Called before every call to the game. */
  onCall?: (op: string, sim: UpgradesSimState) => void;
};

export type UpgradesSimState = {
  open: boolean;
  tab: "opponents" | "upgrades";
  /** The upgrade in the first row. */
  first: number;
  levels: number[];
  currency: number;
  switchOn: boolean;
  /** Something lies over the buttons. */
  covered: boolean;
  /** The Research level: rows above it are not open. */
  opened: number;
  /** The upgrades bought, in order. */
  bought: number[];
};

/** As the game shortens a number: rounded up to three digits. */
export const shownAs = (value: number): string => {
  if (value < 1000) {
    return String(Math.floor(value));
  }
  const thousands = Math.floor(Math.log10(value) / 3);
  const unit = 1000 ** thousands;
  const step = 10 ** (Math.floor(Math.log10(value)) - 2);
  return `${Number(((Math.ceil(value / step - 1e-9) * step) / unit).toFixed(2))}${["", "K", "M", "B", "T"][thousands]}`;
};

export const createUpgradesSim = (options: UpgradesSimOptions) => {
  const { account } = options;
  const state: UpgradesSimState = {
    open: false,
    tab: "opponents",
    first: 0,
    levels: account.upgradeLevels.map((level) => level ?? 0),
    currency: options.currency,
    switchOn: false,
    covered: false,
    opened: 21,
    bought: [],
  };
  const base = createSim(
    { map: options.map ?? 251, rolls: 0, missing: [] },
    ({ map }) => options.save(state.levels, map)
  );
  const inner = base.deps.game;
  const token = createCancellationToken();
  let events: { at: number; run: () => void }[] = [];
  let buyClicks = 0;
  let lostOthers = options.lostOthers ?? 0;
  const switchClicks: Point[] = [];

  const costOf = (upgrade: number): number =>
    upgradeCost(
      upgrade,
      { ...account, upgradeLevels: state.levels },
      50,
      options.serverCost
    )!;
  const isMax = (upgrade: number): boolean =>
    state.levels[upgrade]! >= (UPGRADES[upgrade]!.cap ?? Infinity);
  const canBuy = (upgrade: number): boolean =>
    !isMax(upgrade) && state.currency >= costOf(upgrade);

  const buy = (upgrade: number): void => {
    if (upgrade >= state.opened || state.switchOn || !canBuy(upgrade)) {
      return;
    }
    const cost = costOf(upgrade);
    state.currency -= options.takes?.(cost) ?? cost;
    state.levels[upgrade]!++;
    state.bought.push(upgrade);
  };

  const clickScreen = ({ x, y }: Point): void => {
    if (
      x >= SWITCH.left &&
      x <= SWITCH.right &&
      y >= SWITCH.top &&
      y <= SWITCH.bottom
    ) {
      switchClicks.push({ x, y });
      return;
    }
    if (x === CLOSE_POINT.x && y === CLOSE_POINT.y) {
      state.open = false;
      return;
    }
    if (state.tab === "upgrades" && x >= 599 && x <= 697) {
      const row = Array.from({ length: ROWS }).findIndex(
        (_, n) => Math.abs(y - buyPoint(n).y) <= 20
      );
      if (row >= 0) {
        const upgrade = state.first + row;
        buyClicks++;
        const fault = options.fault?.(buyClicks);
        if (typeof fault === "number") {
          events.push({
            at: base.deps.now() + fault,
            run: () => buy(upgrade),
          });
        } else if (fault === undefined) {
          buy(upgrade);
        }
        return;
      }
    }
    if (lostOthers > 0) {
      lostOthers--;
      return;
    }
    const tab = (["opponents", "upgrades"] as const).find(
      (name) => TAB_POINTS[name].x === x && TAB_POINTS[name].y === y
    );
    if (tab !== undefined) {
      state.tab = tab;
    } else if (state.tab === "upgrades" && x === scrollPoint(0).x) {
      state.first = Array.from({ length: LAST_FIRST + 1 }).findIndex(
        (_, first) => scrollPoint(first).y === y
      );
    }
  };

  /** The line over the rows: the numbers by where the letters begin. */
  const header = (x: number): string => {
    const damage = baseDamageWith(5870, account, {
      ...account,
      upgradeLevels: state.levels,
    })!;
    const shown = (value: number) =>
      Math.floor(value).toLocaleString("en-US").replaceAll("0", "O");
    return (
      {
        [LIVES_LINE.starts]: "5Lives",
        [CURRENCY_LINE.starts]: `${options.perHour === null ? "?" : shown(options.perHour ?? 11_541)}/hr`,
        [BASE_DAMAGE_LINE.starts]: `${shown(damage)}BaseDMG`,
      }[x + 3] ?? ""
    );
  };

  const text = ({ region: { x, y } }: ReadTextRequest): string => {
    if (state.tab !== "upgrades") {
      return "";
    }
    const row = Math.floor((y - 173) / 52);
    const upgrade = state.first + row;
    const info = UPGRADES[upgrade];
    if (info === undefined || upgrade >= state.opened) {
      return "???";
    }
    const from = y - 52 * row;
    if (x === 176) {
      // Two lines of text under each name
      const name = info.name.replaceAll(" ", "").replaceAll("j", "i");
      return from !== 179
        ? "????,?"
        : upgrade === 1
          ? `${name}?Currentmaxisa7?`
          : name;
    }
    const level = state.levels[upgrade]!;
    const cap = info.cap;
    if (from === 184) {
      return isMax(upgrade)
        ? "??"
        : `Lv${level}${cap === null ? "" : `/${cap}`}`.replaceAll("0", "O");
    }
    if (from === 195) {
      return isMax(upgrade) ? "MAXLV" : "??";
    }
    return from === 206 && !isMax(upgrade)
      ? `?${shownAs(state.currency)}${canBuy(upgrade) ? "/" : "?"}${shownAs(costOf(upgrade))}`
      : "";
  };

  const read = (request: ReadTextRequest): TextRead => {
    const { x, y } = request.region;
    if (state.tab !== "upgrades" || y !== BASE_DAMAGE_LINE.y) {
      return { text: text(request), places: [] };
    }
    const line = header(x);
    return {
      text: line,
      places: [...line].map((letter, i) => ({
        x: x + 3 + 8 * i,
        width: 7,
        text: letter === "?" ? null : letter,
        nearest: letter,
        best: 0,
        nextBest: 9,
      })),
    };
  };

  const painted = (): Map<string, Hsv> => {
    const colours = new Map<string, Hsv>();
    if (state.open) {
      colours.set(`${CLOSE_POINT.x},${CLOSE_POINT.y}`, {
        h: 0,
        s: 255,
        v: 255,
      });
    }
    if (state.open && state.tab === "upgrades" && !state.covered) {
      for (let row = 0; row < ROWS; row++) {
        const upgrade = state.first + row;
        if (upgrade >= state.opened) {
          continue;
        }
        const picture = state.switchOn
          ? "doubler"
          : canBuy(upgrade)
            ? "lit"
            : "dull";
        UPGRADE_BUTTON.at.forEach(({ x, y }, i) => {
          const corner = buttonCorner(row);
          colours.set(
            `${corner.x + x},${corner.y + y}`,
            UPGRADE_BUTTON.pictures[picture][i]!
          );
        });
      }
    }
    return colours;
  };

  const called = (op: string): void => {
    token.throwIfCancelled();
    options.onCall?.(op, state);
    token.throwIfCancelled();
  };
  const isInTown = () => base.state.map === TOWN && !state.open;
  const look = (async (target: Target) => {
    called("look");
    const isLabel = Object.values(namedTargets(target)).some(
      ({ image }) => "image" in STATION_LABEL && image === STATION_LABEL.image
    );
    return isLabel
      ? perTarget(target, ({ image }) =>
          "image" in STATION_LABEL &&
          image === STATION_LABEL.image &&
          isInTown()
            ? [{ point: LABEL, score: 1 }]
            : []
        )
      : inner.look(target);
  }) as typeof inner.look;

  const deps = {
    ...base.deps,
    token,
    wait: async (ms: number): Promise<void> => {
      token.throwIfCancelled();
      await base.deps.wait(ms);
      const due = events.filter(({ at }) => at <= base.deps.now());
      events = events.filter((event) => !due.includes(event));
      for (const { run } of due) {
        run();
      }
    },
    game: {
      ...inner,
      look,
      click: async (point, o) => {
        called("click");
        if (state.open) {
          clickScreen(point);
          return;
        }
        const button = {
          x: LABEL.x + BUTTON_FROM_LABEL.x,
          y: LABEL.y + BUTTON_FROM_LABEL.y,
        };
        if (isInTown() && point.x === button.x && point.y === button.y) {
          state.open = true;
          state.tab = "opponents";
          return;
        }
        await inner.click(point, o);
      },
      readText: async (request, o) => {
        called("readText");
        return state.open ? read(request) : inner.readText(request, o);
      },
      readSlots: async ({ positions }) => {
        called("readSlots");
        if (positions[0]?.y === TAB_POINTS.upgrades.y) {
          return {
            slots: Object.keys(TAB_POINTS).map((name) => ({
              value: null,
              best: 99,
              nextBest: 99,
              nearest: 0,
              hsv: { h: 0, s: 0, v: 0 },
              bright: state.open && state.tab === name ? 800 : 0,
            })),
            timedOut: false,
          };
        }
        const colours = painted();
        return {
          slots: positions.map(({ x, y }) => ({
            value: null,
            best: 99,
            nextBest: 99,
            nearest: 0,
            hsv: colours.get(`${x},${y}`) ?? { h: 64, s: 84, v: 70 },
            bright: 0,
          })),
          timedOut: false,
        };
      },
    } satisfies typeof inner,
  };
  return {
    deps,
    state,
    token,
    logs: base.logs,
    saves: base.saves,
    character: base.state,
    costOf,
    buyClicks: () => buyClicks,
    switchClicks,
  };
};
