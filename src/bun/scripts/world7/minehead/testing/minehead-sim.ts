// A Minehead game behind the Game seam, played by the rules module: tiles,
// numbers and icons where the readers look for them, on a clock of its own. It
// loses and delays clicks, draws a Lava message over ATTACK and leaves tiles
// unreadable, as told. Around the game are the town, the Opponent tab with its
// START and daily tries, and the Upgrades tab.

import {
  clickButton,
  clickTile,
  dealGrid,
  type GridTile,
} from "@/shared/minehead/deal";
import {
  attack,
  type GameKit,
  hit,
  type MineheadGame,
  newTurn,
  startGame,
} from "@/shared/minehead/game";
import { baseDamageWith, opponentHp } from "@/shared/minehead/rules";
import { type GridSize, OPPONENTS } from "@/shared/minehead/tables";
import { seeded } from "@/shared/seeded";
import type {
  Game,
  Hsv,
  Point,
  ReadTextRequest,
  TextRead,
} from "../../../../game/game";
import {
  type CancellationToken,
  createCancellationToken,
} from "../../../../utils/cancellation-token";
import { createFakeGame } from "../../../_shared/testing/fake-game";
import { LAVA_MESSAGE, lavaMessageX } from "../../../game-nav/lava-message";
import { STATION_LABEL } from "../../../game-nav/world-7-town";
import {
  ADDITIVE_LINE,
  CROWN_LINE,
  HIT_LINE,
  HP_LINE,
  USES_LINE,
} from "../game-numbers";
import {
  BUTTON_CORNER,
  crownPlaces,
  goldenPlaces,
  lifePlaces,
} from "../game-screen";
import {
  ATTACK,
  BLUE_CROWN,
  COVER,
  DEPTH_CHARGE_BUTTON,
  GOLDEN_TILE,
  PANEL,
} from "../looks";
import { BUTTON_FROM_LABEL, CLOSE_POINT, TAB_HP_REGION } from "../opponent-tab";
import type { Look } from "../spots";
import {
  BASE_DAMAGE_LINE,
  CHARGES_LINE,
  CURRENCY_LINE,
  LIVES_LINE,
  NO_TRIES_LINE,
  START_POINT as START,
  type Tab,
  TAB_POINTS,
  TRIES_LINE,
} from "../tab-numbers";
import { tileRects } from "../tile-layout";
import { createUpgradeRows, type RowsOptions, rowsState } from "./upgrade-rows";

export type SimClick = { point: Point; at: number; what: string };

/** What becomes of a click: it is lost, or shows this much later. */
export type Fault = "lost" | number;

export type SimOptions = {
  kit: GameKit;
  grid: GridSize;
  opponent?: number;
  /** The true base damage. */
  baseDamage: number;
  seed?: number;
  /** By the number of the click, from 1. */
  fault?: (click: number, what: string) => Fault | undefined;
  /** What the game's Hit is off the rules by, by the Turn from 1. */
  factor?: (turn: number) => number;
  /** Whether a click on a Depth Charge under square 166 is saved. */
  saves?: boolean;
  hitReads?: boolean;
  /** The Opponent on the tab after the game, when not the one by the rules. */
  onTab?: number;
  /** Daily tries left, 3 a day. */
  tries?: number;
  /** Depth Charges on the tab, when not those of a Turn. */
  chargesOnTab?: number;
  /** The Upgrades tab has its rows, and the base damage follows what is
   *  bought. Without them the levels stand still. */
  rows?: RowsOptions & { currency: number };
  /** Whether a line of the tabs does not read, by how often the screen was
   *  opened. */
  blind?: (line: TabLine, opened: number) => boolean;
};

export type TabLine =
  | "hp"
  | "charges"
  | "tries"
  | "lives"
  | "currency"
  | "base damage";

const TRIES_A_DAY = 3;

const READ_MS = { slots: 30, classify: 60, text: 10, look: 30 };
/** After ATTACK or a lost life (#539). */
const DEAL = { leaves: 500, lies: 3500, takesClicks: 3800 };
const CLOSES_MS = 3000;
const OPENS_MS = 400;
const LABEL: Point = { x: 500, y: 300 };
/** Low enough that a click on its X falls on ATTACK too. */
const LAVA_AT: Point = { x: 552, y: 58 };
const NOTHING: Hsv = { h: 64, s: 84, v: 70 };

type Shown = "game" | "town" | "tab";

/** Letters from a place on, as wide as the heading font has them. */
const writtenFrom = (text: string, left: number): TextRead =>
  written(text, left + (text.length * 8) / 2);

const isIn = (
  { x, y }: Point,
  [left, top, right, bottom]: readonly [number, number, number, number]
) => x >= left && x <= right && y >= top && y <= bottom;

const whole = (n: number): string =>
  Math.floor(Math.max(0, n)).toLocaleString("en-US");

/** The letters of a line, ending or centred where the game has them. */
const written = (text: string, centre: number): TextRead => {
  const width = 8;
  const left = centre - (text.length * width) / 2;
  return {
    text,
    places: [...text].map((letter, i) => ({
      x: left + i * width,
      width,
      text: letter,
      nearest: letter,
      best: 0,
      nextBest: 9,
    })),
  };
};

export const createMineheadSim = (options: SimOptions) => {
  const { saves = true } = options;
  let { baseDamage } = options;
  let { kit } = options;
  const random = seeded(options.seed ?? 1);
  /** Square 166 saves or not as told, whatever else chance decides. */
  const onClick = () => (saves ? 0 : 0.99);
  const rects = tileRects(options.grid);

  let now = 1_000_000;
  let shown: Shown = "game";
  let opponent = options.opponent ?? 3;
  let turn = 1;
  let turnAt = Number.NEGATIVE_INFINITY;
  let endsAt: number | null = null;
  let isWon = false;
  let lava = false;
  let clicks = 0;
  let tab: Tab = "opponents";
  let tries = options.tries ?? TRIES_A_DAY;
  let opened = 0;
  let isFirstDeal = false;
  const starts: number[] = [];
  let state: MineheadGame = startGame(kit, opponentHp(opponent) / baseDamage);
  let grid: GridTile[] = [];
  const unreadable = new Set<number>();
  const landed: SimClick[] = [];
  const sent: SimClick[] = [];
  const attacks: { hit: number; hp: number }[] = [];
  let events: { at: number; run: () => void }[] = [];
  let watchers: (() => void)[] = [];

  const deal = (): void => {
    grid = dealGrid(kit, state.goldenTiles, random);
    state.turn = newTurn(kit, grid.filter(({ golden }) => golden).length);
    unreadable.clear();
  };
  deal();

  const later = (ms: number, run: () => void): void => {
    events.push({ at: now + ms, run });
  };

  const pass = (ms: number): void => {
    const end = now + ms;
    for (;;) {
      const next = events
        .filter(({ at }) => at <= end)
        .toSorted((a, b) => a.at - b.at)[0];
      if (next === undefined) {
        break;
      }
      events = events.filter((event) => event !== next);
      now = Math.max(now, next.at);
      next.run();
    }
    now = end;
    for (const watch of watchers) {
      watch();
    }
  };

  const rowsNow =
    options.rows && rowsState(options.rows.account, options.rows.currency);
  const rows =
    options.rows && rowsNow && createUpgradeRows(options.rows, rowsNow, later);

  // ── The game's side of a click ───────────────────────────────────────────

  const endTurn = (): void => {
    turnAt = now;
    if (state.lives <= 0 || state.hp <= 0) {
      isWon = state.hp <= 0;
      endsAt = now;
      later(CLOSES_MS, () => {
        shown = "town";
        opponent = Math.min(OPPONENTS.length - 1, opponent + (isWon ? 1 : 0));
        tries = Math.min(TRIES_A_DAY, tries + (isWon ? 1 : 0));
      });
      return;
    }
    later(DEAL.leaves, () => {
      isFirstDeal = false;
      turn++;
      deal();
    });
  };

  const takesClicks = () => endsAt === null && now - turnAt >= DEAL.takesClicks;

  const shownHit = (): number =>
    Math.floor(hit(kit, state) * baseDamage * (options.factor?.(turn) ?? 1));

  const onAttack = (): void => {
    if (state.turn.revealed === 0) {
      return;
    }
    const dealt = shownHit();
    attack({ ...kit }, state);
    // The rules' own Hit is taken back: this game's may be off
    state.hp += hit(kit, state) - dealt / baseDamage;
    attacks.push({ hit: dealt, hp: Math.max(0, state.hp * baseDamage) });
    endTurn();
  };

  /** START: the try goes at once, and the panel comes a little later. */
  const begin = (): void => {
    tries--;
    starts.push(opponent);
    isWon = false;
    endsAt = null;
    turn = 1;
    isFirstDeal = true;
    turnAt = now;
    state = startGame(kit, opponentHp(opponent) / baseDamage);
    deal();
    later(OPENS_MS, () => (shown = "game"));
  };

  const land = (point: Point, what: string): void => {
    landed.push({ point, at: now, what });
    if (shown === "town") {
      const button = {
        x: LABEL.x + BUTTON_FROM_LABEL.x,
        y: LABEL.y + BUTTON_FROM_LABEL.y,
      };
      if (point.x === button.x && point.y === button.y) {
        later(OPENS_MS, () => {
          shown = "tab";
          tab = "opponents";
          opened++;
        });
      }
      return;
    }
    if (shown === "tab") {
      if (what === "close") {
        later(OPENS_MS, () => (shown = "town"));
      }
      if (tab === "upgrades" && rows !== undefined) {
        rows.scroll(point);
        if (rows.click(point)) {
          baseDamage = baseDamageWith(
            options.baseDamage,
            options.rows!.account,
            { ...options.rows!.account, upgradeLevels: rowsNow!.levels }
          )!;
          return;
        }
      }
      for (const [name, { x, y }] of Object.entries(TAB_POINTS)) {
        if (isIn(point, [x - 75, y - 13, x + 75, y + 13])) {
          tab = name as Tab;
        }
      }
      if (what === "START" && tab === "opponents" && tries > 0) {
        begin();
      }
      return;
    }
    const { x, y } = lavaMessageX(LAVA_AT);
    if (lava && isIn(point, [x - 8, y - 10, x + 8, y + 10])) {
      lava = false;
    }
    if (!takesClicks()) {
      return;
    }
    if (isIn(point, [528, 54, 630, 97])) {
      onAttack();
      return;
    }
    if (isIn(point, [127, 52, 177, 102])) {
      clickButton(state, grid, random);
      return;
    }
    const at = tileAt(point);
    if (at >= 0 && clickTile(kit, state, grid, at, onClick) === "life") {
      endTurn();
    }
  };

  const tileAt = ({ x, y }: Point): number =>
    rects.findIndex((rect) =>
      isIn({ x, y }, [
        rect.x,
        rect.y,
        rect.x + rect.width,
        rect.y + rect.height,
      ])
    );

  const nameOf = (point: Point): string => {
    if (
      isIn(point, [START.x - 110, START.y - 20, START.x + 110, START.y + 20])
    ) {
      return shown === "tab" ? "START" : `tile ${tileAt(point)}`;
    }
    if (isIn(point, [13, 247, 104, 279]) && shown === "tab") {
      return "Doubler switch";
    }
    if (point.x === CLOSE_POINT.x && point.y === CLOSE_POINT.y) {
      return "close";
    }
    if (isIn(point, [127, 52, 177, 102])) {
      return "button";
    }
    if (isIn(point, [528, 40, 630, 97])) {
      return point.x === lavaMessageX(LAVA_AT).x ? "lava" : "attack";
    }
    return shown === "game" ? `tile ${tileAt(point)}` : "town";
  };

  // ── What the screen shows ────────────────────────────────────────────────

  /** null while the covers fly. */
  const tilesLie = (): boolean =>
    endsAt !== null ||
    (now - turnAt < DEAL.leaves && !isFirstDeal) ||
    now - turnAt >= DEAL.lies;

  const painted = (): Map<string, Hsv> => {
    const colours = new Map<string, Hsv>();
    const paint = <Name extends string>(
      { at, pictures }: Look<Name>,
      name: Name,
      corner: Point
    ) =>
      at.forEach(({ x, y }, i) =>
        colours.set(`${corner.x + x},${corner.y + y}`, pictures[name][i]!)
      );
    if (shown === "tab") {
      colours.set(`${CLOSE_POINT.x},${CLOSE_POINT.y}`, {
        h: 0,
        s: 255,
        v: 255,
      });
      if (tab === "upgrades") {
        rows?.paint(colours);
      }
    }
    if (shown !== "game") {
      return colours;
    }
    const FROM_WINDOW = { x: 0, y: 0 };
    paint(PANEL, "game", FROM_WINDOW);
    if (!lava) {
      paint(ATTACK, state.turn.revealed > 0 ? "lit" : "dull", FROM_WINDOW);
    }
    lifePlaces(kit.lives).forEach(({ look, corner }, i) =>
      paint(
        look,
        i < state.blocks ? "block" : i < state.lives ? "life" : "lost",
        corner
      )
    );
    goldenPlaces(kit).forEach(({ corner }, i) =>
      paint(GOLDEN_TILE, i < state.goldenTiles ? "left" : "used", corner)
    );
    crownPlaces.forEach(({ corner }, i) =>
      paint(BLUE_CROWN, i < state.blueCrowns ? "filled" : "empty", corner)
    );
    paint(
      DEPTH_CHARGE_BUTTON,
      state.turn.buttonBroke
        ? "broken"
        : state.buttonUses > 0
          ? "whole"
          : "spent",
      BUTTON_CORNER
    );
    if (tilesLie()) {
      grid.forEach(({ revealed, golden }, i) => {
        if (!revealed) {
          paint(COVER, golden ? "golden" : "plain", rects[i]!);
        }
      });
    }
    return colours;
  };

  const textIn = ({ region }: ReadTextRequest): TextRead => {
    const isLine = (line: { request: ReadTextRequest }) =>
      line.request.region.x === region.x && line.request.region.y === region.y;
    const none: TextRead = { text: "", places: [] };
    if (shown === "tab") {
      const onTab = options.onTab ?? opponent;
      const lines: [TabLine, Tab, Pick<ReadTextRequest, "region">, TextRead][] =
        [
          [
            "hp",
            "opponents",
            { region: { ...TAB_HP_REGION, y: 312 } },
            written(`${whole(opponentHp(onTab))}H`, 355),
          ],
          [
            "charges",
            "opponents",
            CHARGES_LINE.request(CHARGES_LINE.y),
            written(
              `${options.chargesOnTab ?? kit.depthCharges}Depth Charges`,
              367
            ),
          ],
          [
            "tries",
            "opponents",
            (tries > 0 ? TRIES_LINE : NO_TRIES_LINE).request(
              (tries > 0 ? TRIES_LINE : NO_TRIES_LINE).y
            ),
            written(tries > 0 ? String(tries) : "None!", 214),
          ],
          [
            "lives",
            "upgrades",
            LIVES_LINE.request(LIVES_LINE.y),
            writtenFrom(`${kit.lives}Lives`, LIVES_LINE.starts),
          ],
          [
            "currency",
            "upgrades",
            CURRENCY_LINE.request(CURRENCY_LINE.y),
            writtenFrom("11,541/hr", CURRENCY_LINE.starts),
          ],
          [
            "base damage",
            "upgrades",
            BASE_DAMAGE_LINE.request(BASE_DAMAGE_LINE.y),
            writtenFrom(
              `${whole(baseDamage).replaceAll("0", "O")}BaseDMG`,
              BASE_DAMAGE_LINE.starts
            ),
          ],
        ];
      const line = lines.find(
        ([, on, at]) =>
          on === tab && at.region.x === region.x && at.region.y === region.y
      );
      if (line === undefined && tab === "upgrades") {
        return {
          text: rows?.text({ region } as ReadTextRequest) ?? "",
          places: [],
        };
      }
      return line === undefined || options.blind?.(line[0], opened) === true
        ? none
        : line[3];
    }
    if (shown !== "game") {
      return none;
    }
    if (isLine(HP_LINE)) {
      return state.hp <= 0
        ? none
        : written(`${whole(state.hp * baseDamage)}H`, HP_LINE.centre);
    }
    if (isLine(HIT_LINE)) {
      return state.turn.revealed === 0 || lava || options.hitReads === false
        ? none
        : written(`${whole(shownHit())}DmG`, HIT_LINE.centre);
    }
    if (isLine(USES_LINE)) {
      return written(
        state.turn.buttonBroke ? "BUTT0NBR0KE" : `${state.buttonUses}USESLEFT`,
        USES_LINE.centre
      );
    }
    if (isLine(ADDITIVE_LINE)) {
      return written(`+${whole(state.additive)}%DMG`, ADDITIVE_LINE.centre);
    }
    return isLine(CROWN_LINE)
      ? written(
          `${(kit.crownMultiplier ** state.turn.crowns).toFixed(2)}x`,
          740
        )
      : none;
  };

  const token: CancellationToken = createCancellationToken();
  const fake = createFakeGame((target) => {
    const { image } = target;
    if (image === LAVA_MESSAGE.image) {
      return lava ? [LAVA_AT] : [];
    }
    return "image" in STATION_LABEL &&
      image === STATION_LABEL.image &&
      shown === "town"
      ? [LABEL]
      : [];
  });

  /** As the Game seam does for a Run: a stop ends the next call. */
  const call = <A extends unknown[], R>(
    ms: number,
    answer: (...args: A) => R
  ) => {
    return async (...args: A): Promise<Awaited<R>> => {
      token.throwIfCancelled();
      const seen = await answer(...args);
      pass(ms);
      return seen;
    };
  };

  const game: Game = {
    ...fake.game,
    look: call(READ_MS.look, fake.game.look as never) as Game["look"],
    readSlots: call(READ_MS.slots, ({ positions }) => {
      const colours = painted();
      const brightAt = ({ x, y }: Point): number =>
        shown !== "tab"
          ? 0
          : (TAB_POINTS[tab].x === x && TAB_POINTS[tab].y === y) ||
              (tab === "opponents" && START.x === x && START.y === y)
            ? 5000
            : 0;
      return {
        slots: positions.map(({ x, y }: Point) => ({
          value: null,
          best: 99,
          nextBest: 99,
          nearest: 0,
          hsv: colours.get(`${x},${y}`) ?? NOTHING,
          bright: brightAt({ x, y }),
        })),
        timedOut: false,
      };
    }) as Game["readSlots"],
    classify: call(READ_MS.classify, ({ regions }) =>
      regions.map((_: unknown, i: number) => {
        const tile = grid[i];
        if (shown !== "game" || tile === undefined || !tilesLie()) {
          return { image: null, score: 0, nonZeroPixels: 7 };
        }
        if (!tile.revealed) {
          return {
            image: null,
            score: 0,
            nonZeroPixels: tile.golden ? 60 : 0,
          };
        }
        return unreadable.has(i)
          ? { image: null, score: 0.5, nonZeroPixels: 300 }
          : {
              image: `tile_${tile.tile}${tile.blueCrown ? "_crown" : ""}`,
              score: 1,
              nonZeroPixels: 300,
            };
      })
    ) as Game["classify"],
    readText: call(READ_MS.text, textIn),
    click: call(0, (point: Point, given?: { holdTime?: number }) => {
      clicks++;
      const what = nameOf(point);
      sent.push({ point, at: now, what });
      const fault = options.fault?.(clicks, what);
      if (fault !== "lost") {
        later(fault ?? 0, () => land(point, what));
      }
      pass(given?.holdTime ?? 80);
    }) as Game["click"],
  };

  return {
    setup: options,
    game,
    token,
    wait: async (ms: number): Promise<void> => {
      token.throwIfCancelled();
      pass(ms);
      token.throwIfCancelled();
    },
    now: () => now,
    /** The game as it truly is. */
    state: () => state,
    grid: () => grid,
    /** Puts the Turn's tiles in place of those dealt. */
    lay: (tiles: readonly number[], golden: readonly number[] = []): void => {
      grid = tiles.map((tile, i) => ({
        tile,
        blueCrown: false,
        golden: golden.includes(i),
        revealed: false,
        saved: false,
      }));
      state.turn = newTurn(kit, golden.length);
      state.turn.depthCharges = tiles.filter((tile) => tile === 0).length;
    },
    /** A click by the player, which always lands. */
    playerClicks: (point: Point): void => land(point, "player"),
    playerOpens: (at: number): void => {
      const { x, y } = rects[at]!;
      land({ x: x + 5, y: y + 5 }, "player");
    },
    showLava: (): void => {
      lava = true;
    },
    isLavaShown: () => lava,
    /** Tiles that do not read once they are open. */
    blur: (...tiles: number[]): void => {
      for (const at of tiles) {
        unreadable.add(at);
      }
    },
    setKit: (changed: GameKit): void => {
      kit = changed;
    },
    /** Asked whenever time passes. */
    watch: (watcher: () => void): void => {
      watchers.push(watcher);
    },
    unwatch: (): void => {
      watchers = [];
    },
    shown: () => shown,
    turn: () => turn,
    isWon: () => isWon,
    tries: () => tries,
    /** The rows of the Upgrades tab; there are some only when asked for. */
    rows: rowsNow,
    buyClicks: () => rows?.buyClicks() ?? 0,
    /** The Opponent of each game that was started. */
    starts,
    opponent: () => opponent,
    /** Shows no game: the town, as after a Game restart. */
    showTown: (): void => {
      shown = "town";
    },
    showGame: (): void => {
      shown = "game";
    },
    sent,
    landed,
    attacks,
    keys: () => fake.calls.filter(({ op }) => op === "key").length,
    pass,
  };
};

export type MineheadSim = ReturnType<typeof createMineheadSim>;
