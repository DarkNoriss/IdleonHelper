// The Minehead screen's Upgrades tab for the `buy` mode's tests, on top of the
// Observation trip's stand-in for the game: the town, the tabs, the scroll bar
// and the rows as the game's code has them (docs/game-data/minehead.md). It
// loses and delays clicks as told. Time is virtual: only `wait` moves it.

import { baseDamageWith } from "@/shared/minehead/rules";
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
  createUpgradeRows,
  type RowsOptions,
  type RowsState,
  rowsState,
} from "./upgrade-rows";

const TOWN = 300;
const LABEL: Point = { x: 500, y: 300 };
/** The Minehead Doubler switch: no click may ever go there. */
const SWITCH = { left: 13, right: 104, top: 247, bottom: 279 };

export type UpgradesSimOptions = Omit<RowsOptions, "account"> & {
  account: MineheadSave;
  currency: number;
  save: (levels: readonly (number | null)[], map: number) => RawJson;
  map?: number;
  /** Mine Currency per hour; null: it does not read. */
  perHour?: number | null;
  /** Clicks on the scroll bar and on tabs that do nothing, the first ones. */
  lostOthers?: number;
  /** Called before every call to the game. */
  onCall?: (op: string, sim: UpgradesSimState) => void;
};

export type UpgradesSimState = RowsState & {
  open: boolean;
  tab: "opponents" | "upgrades";
  /** Something lies over the buttons. */
  covered: boolean;
};

export const createUpgradesSim = (options: UpgradesSimOptions) => {
  const { account } = options;
  const state: UpgradesSimState = {
    open: false,
    tab: "opponents",
    ...rowsState(account, options.currency),
    covered: false,
  };
  const base = createSim(
    { map: options.map ?? 251, rolls: 0, missing: [] },
    ({ map }) => options.save(state.levels, map)
  );
  const inner = base.deps.game;
  const token = createCancellationToken();
  let events: { at: number; run: () => void }[] = [];
  let lostOthers = options.lostOthers ?? 0;
  const rows = createUpgradeRows(options, state, (ms, run) => {
    events.push({ at: base.deps.now() + ms, run });
  });
  const switchClicks: Point[] = [];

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
    if (state.tab === "upgrades" && rows.click({ x, y })) {
      return;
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
    } else if (state.tab === "upgrades") {
      rows.scroll({ x, y });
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

  const read = (request: ReadTextRequest): TextRead => {
    const { x, y } = request.region;
    if (state.tab !== "upgrades" || y !== BASE_DAMAGE_LINE.y) {
      return {
        text: state.tab === "upgrades" ? rows.text(request) : "",
        places: [],
      };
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
      rows.paint(colours);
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
    costOf: rows.costOf,
    buyClicks: rows.buyClicks,
    switchClicks,
  };
};
