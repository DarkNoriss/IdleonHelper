// Plays a Minehead game that stands to its end (ADR 0074, 0075): one input,
// then reads until they show what it did, then the next. What the reads show
// is laid over what the rules say, and where the two differ the screen wins.

import {
  DEPTH_CHARGE,
  hit,
  type MineheadGame,
} from "../../../../shared/minehead/game";
import {
  applyMove,
  type PlayedGame,
  type PlayedMove,
  type PlayedTurn,
} from "../../../../shared/minehead/played-game";
import { opponentHp } from "../../../../shared/minehead/rules";
import {
  type Move,
  nextMove,
  type PlayRule,
} from "../../../../shared/minehead/simulator";
import { OPPONENTS } from "../../../../shared/minehead/tables";
import type { Game, Point } from "../../../game/game";
import { LAVA_MESSAGE, lavaMessageX } from "../../game-nav/lava-message";
import {
  type CountersRead,
  type GridRead,
  isGameStanding,
  readCounters,
  readGrid,
  readHit,
  readHp,
  type TileRead,
} from "./game-screen";
import { gameOnScreen } from "./game-state";
import { createHitCheck, type HitCheck, type Implied } from "./hit-check";
import type { MineheadAccountNow } from "./minehead-account";
import type { MineheadMemory, RememberedGame } from "./minehead-memory";
import type { GamePlanning } from "./planning-thread";
import { tileRects } from "./tile-layout";

export type PlayerDeps = {
  game: Pick<Game, "look" | "readSlots" | "classify" | "readText" | "click">;
  log: (level: "info" | "warn" | "error", msg: string) => void;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  planning: GamePlanning;
  memory: MineheadMemory;
  keepFrame: (why: string) => Promise<void>;
};

/** Nothing the Script sent showed. The game stands as it was. */
export class InputNotTaken extends Error {}

export const ATTACK_POINT: Point = { x: 579, y: 75 };
export const CHARGE_BUTTON_POINT: Point = { x: 152, y: 77 };

/** Half a second repeats some of the game's clicks. */
const CLICK = { holdTime: 50 };
/** How long an input gets to show: the longest stall measured is about 1 s. */
const SHOWS_MS = 1500;
const POLL_MS = 100;
/** After so many clicks that did nothing a Lava message is looked for. */
const CLICKS_BEFORE_LAVA = 3;
const MOST_CLICKS = 6;
/** The game deals a Turn in 3.8 s; a stall makes that longer. */
const DEAL_MS = 15_000;
/** Covers fly over their neighbours for up to a second. */
const FLIES_MS = 1500;
/** So many tiles may be covered by something. With more the grid is not where
 *  the Save says it is. */
const MOST_UNREAD = 0.25;
/** The X of a Lava message ends 2 px above ATTACK: a click up to here is clear
 *  of it. */
const CLEAR_OF_ATTACK_Y = 50;
/** A Turn that takes longer to come may be covered by a message. */
const DEAL_IS_LATE_MS = 5000;
const LAVA_CLICKS = 3;
const LAVA_SETTLES_MS = 300;
/** After a click was sent again: a stalled game shows the first one with it. */
const LATE_ONE_MS = 300;
/** Without any base damage the first Hit gives it. Until then only how much HP
 *  is left counts, so a game of middling length is as good as any. */
const GUESSED_TURNS_HP = 500;
/** A base damage off by more makes the Play rule worth asking again. */
const WORTH_ASKING = 0.01;
/** An HP this close to the Opponent's own says that nothing was dealt yet. */
const FULL_HP = 0.05;

const isOpen = (tile: TileRead | null | undefined) =>
  tile?.state === "revealed";
const isCovered = (tile: TileRead | null | undefined) =>
  tile?.state === "covered";
const areAllCovered = (tiles: GridRead["tiles"]) => tiles.every(isCovered);
const count = (tiles: GridRead["tiles"], is: (t: TileRead | null) => boolean) =>
  tiles.filter(is).length;
const isCharge = (tile: TileRead | null) =>
  tile?.state === "revealed" && tile.tile === DEPTH_CHARGE;

const whole = (n: number): string => Math.round(n).toLocaleString("en-US");

const moveText = (move: PlayedMove): string => {
  switch (move.move) {
    case "tile":
      return `${move.tile ?? "?"}${move.blueCrown ? "c" : ""}${move.golden ? "g" : ""}`;
    case "depthCharge":
      return move.took === "block" ? "Block" : "life";
    case "saved":
      return "saved";
    case "button":
      return move.broke ? "button, broke" : "button";
  }
};

export type GameEnd = "won" | "lost" | "closed";

/** A game the Script started itself: what the tabs showed before START. */
export type StartedGame = {
  baseDamage: number;
  /** The chance to win it, 0 to 1. */
  chance: number;
  /** The share of the HP it is expected to take. */
  expected: { mean: number; spread: number };
};

/** What ends before a Turn comes: the one before, or START. */
type Before = "attack" | "life" | "start";
/** The tab's base damage counts as the Hit of no Turn. */
const NO_TURN = 0;

/**
 * @param account - For a started game with the Opponent, the lives and the
 *   Depth Charges that the tabs showed.
 * @param started - null for a game that stood already.
 */
export const createGamePlayer = (
  deps: PlayerDeps,
  account: MineheadAccountNow,
  started: StartedGame | null = null
) => {
  const { game: screen, log, wait, now, planning, memory, keepFrame } = deps;

  let opponent = account.opponent ?? 0;
  let { grid: size, kit } = account.setup(opponent);
  const setup = () => ({ grid: size, kit });

  /** null before the first look at the numbers. */
  let state: MineheadGame | null = null;
  let grid: GridRead = { tiles: [], lives: null, blocks: null };
  let hpShown = 0;
  let base: { value: number; isMeasured: boolean } = {
    value: 1,
    isMeasured: false,
  };
  let hits: HitCheck = createHitCheck([]);
  /** The last Hit, in base damages, when only the HP's fall can tell it. */
  let byFall: { turn: number; dealt: number } | null = null;
  /** Played by the app from its first Turn, with every Hit compared. */
  let isWhole = false;
  let turnCount = 0;
  let silent = new Set<number>();
  let isSaved = false;
  /** Tiles given up, with what they count as. */
  let unread = new Map<number, TileRead>();
  let pending: number | null = null;
  let record: PlayedGame | null = null;

  const turnNow = (): PlayedTurn => record!.turns.at(-1)!;

  /** @param isOver - The Turn is: what was seen in it holds for no other. */
  const remember = (isOver = false): void => {
    if (state === null) {
      return;
    }
    memory.remember({
      opponent,
      hp: hpShown,
      lives: state.lives,
      depthCharges: kit.depthCharges,
      measured: base.isMeasured ? hits.steady() : null,
      hits: hits.all(),
      squareSaves: state.squareSaves,
      isWhole,
      turns: turnCount,
      turn: {
        silent: [...silent],
        isSaved,
        unread: [...unread],
        clicked: state.turn.clicked,
        pending,
        buttonPresses: state.turn.buttonPresses,
        buttonUses: state.buttonUses,
        open: isOver ? null : count(grid.tiles, isOpen),
      },
    });
  };

  const tellStands = (): void =>
    memory.stands({
      hp: state === null ? null : hpShown,
      lives: state?.lives ?? null,
      turn: turnCount === 0 ? null : turnCount,
      seenAt: now(),
    });

  // ── Reads ────────────────────────────────────────────────────────────────

  /** The grid, with the tiles given up as what they count as. */
  const see = async (): Promise<GridRead> => {
    const read = await readGrid(screen, setup());
    return {
      ...read,
      tiles: read.tiles.map((tile, i) =>
        tile === null ? (unread.get(i) ?? null) : tile
      ),
    };
  };

  /** Asks until `isDone`, or for `forMs`; the last answer. */
  const until = async <T>(
    forMs: number,
    ask: () => Promise<T>,
    isDone: (answer: T) => boolean
  ): Promise<T> => {
    const deadline = now() + forMs;
    for (;;) {
      // Asked before the read, so the last read is never an early one.
      const isLast = now() >= deadline;
      const answer = await ask();
      if (isDone(answer) || isLast) {
        return answer;
      }
      await wait(POLL_MS);
    }
  };

  /** Closes a Lava message, clear of ATTACK; whether there was one. */
  const closeLava = async (): Promise<boolean> => {
    for (let clicks = 0; ; clicks++) {
      const [seen] = await screen.look(LAVA_MESSAGE);
      if (seen === undefined) {
        return clicks > 0;
      }
      if (clicks === LAVA_CLICKS) {
        log(
          "warn",
          `the message from Lava is still there after ${LAVA_CLICKS} clicks on its X`
        );
        return true;
      }
      if (clicks === 0) {
        log("info", "close the message from Lava: it covers ATTACK");
      }
      const { x, y } = lavaMessageX(seen.point);
      await screen.click({ x, y: Math.min(y, CLEAR_OF_ATTACK_Y) }, CLICK);
      await wait(LAVA_SETTLES_MS);
    }
  };

  // ── Input ────────────────────────────────────────────────────────────────

  /**
   * Sends an input until a read shows that it landed.
   * @param input.isUnread - Asked when no read showed it: whether it landed and
   *   only what it did stays unread.
   * @param input.onNothing - Told before it is sent again.
   * @returns how often it was sent.
   */
  const send = async (
    what: string,
    pointNow: () => Point,
    hasLanded: () => Promise<boolean>,
    {
      isUnread = async () => false,
      onNothing = () => {},
    }: { isUnread?: () => Promise<boolean>; onNothing?: () => void } = {}
  ): Promise<number> => {
    for (let clicks = 1; ; clicks++) {
      await screen.click(pointNow(), CLICK);
      if (
        (await until(SHOWS_MS, hasLanded, (landed) => landed)) ||
        (await isUnread())
      ) {
        return clicks;
      }
      if (clicks === MOST_CLICKS) {
        await keepFrame("no-input");
        throw new InputNotTaken(
          `${clicks} clicks on ${what} showed nothing: the game takes no input, and the Minehead game stands`
        );
      }
      onNothing();
      record!.sentAgain++;
      log("warn", `${what}: the click showed nothing, so it is sent again`);
      if (clicks === CLICKS_BEFORE_LAVA) {
        await closeLava();
      }
    }
  };

  // ── The Hit ──────────────────────────────────────────────────────────────

  const setBase = (value: number, isMeasured: boolean): void => {
    if (state !== null) {
      state.hp = hpShown / value;
    }
    base = { value, isMeasured };
  };

  /** What an unread tile adds to the Hit is not known. */
  const hasGivenUp = (): boolean =>
    [...unread.values()].some((as) => !isCharge(as));

  /** What a Hit in HP says of base damage; null when it says nothing. */
  const impliedBy = (shown: {
    value: number;
    step: number;
  }): Implied | null => {
    const dealt = hit(kit, state!);
    return dealt > 0 && shown.value > 0 && !hasGivenUp()
      ? { baseDamage: shown.value / dealt, error: shown.step / shown.value }
      : null;
  };

  /**
   * Compares the Hit shown with the one worked out, and lets the screen
   * correct base damage. The first one of a game that was taken over is taken
   * as soon as a tile gives one.
   * @returns whether base damage changed enough to choose the Play rule anew.
   */
  const compareHit = async (
    isAttack: boolean
  ): Promise<{ shown: number | null; isOther: boolean }> => {
    const dealt = hit(kit, state!);
    let before: number | null = null;
    // A Hit read too early is that of the tiles before
    const readStill = () =>
      until(
        SHOWS_MS,
        () => readHit(screen),
        (read) => {
          const isSame = read !== null && read.value === before;
          before = read?.value ?? null;
          const implied = read === null ? null : impliedBy(read);
          return implied !== null && base.isMeasured
            ? hits.fits(implied)
            : isSame;
        }
      );
    let shown = await readStill();
    if (shown === null && (await closeLava())) {
      shown = await readStill();
    }
    const implied = shown === null ? null : impliedBy(shown);
    if (implied === null) {
      if (isAttack && dealt > 0) {
        if (shown === null && !hasGivenUp()) {
          log("warn", "the Hit does not read: it is compared by the HP's fall");
          byFall = { turn: turnCount, dealt };
          await keepFrame("hit-unread");
        } else {
          isWhole = false;
        }
      }
      return { shown: shown?.value ?? null, isOther: false };
    }
    return {
      shown: shown!.value,
      isOther: await judge(implied, {
        turn: turnCount,
        counts: isAttack || !base.isMeasured,
        text: `${whole(shown!.value)} shown, ${whole(dealt * base.value)} worked out`,
      }),
    };
  };

  /**
   * Lays what one Hit says of base damage beside the others.
   * @param about.counts - Whether it is the Hit of its Turn, or only a look.
   * @returns whether base damage changed enough to choose the Play rule anew.
   */
  const judge = async (
    implied: Implied,
    about: { turn: number; counts: boolean; text: string }
  ): Promise<boolean> => {
    const wasMeasured = base.isMeasured;
    const fitted = hits.fits(implied);
    if (about.counts) {
      hits.add(about.turn, implied);
    }
    if (wasMeasured && !fitted) {
      log("warn", `the Hit does not fit: ${about.text}`);
      await keepFrame("hit-off");
    }
    if (hits.areRulesWrong() && !account.assumed.combo) {
      stopBuying();
    }
    const { baseDamage } = hits.steady()!;
    const change = Math.abs(baseDamage / base.value - 1);
    if (wasMeasured && hits.fits({ baseDamage: base.value, error: 0 })) {
      return false;
    }
    log(
      "info",
      `base damage is ${whole(baseDamage)} by the Hit, before ${whole(base.value)}`
    );
    setBase(baseDamage, true);
    return change > WORTH_ASKING;
  };

  const stopBuying = (): void => {
    if (memory.buyingStoppedAt() === null) {
      log(
        "error",
        "the Hits do not fit the rules, by a factor that changes from Turn to Turn: nothing more is bought until a whole game fits. The game is played on"
      );
      memory.stopBuying(now());
    }
  };

  // ── A tile ───────────────────────────────────────────────────────────────

  const note = (move: PlayedMove): void => {
    applyMove(kit, state!, move);
    turnNow().moves.push(move);
  };

  const pick = (move: Extract<Move, "golden" | "plain">): number => {
    const covered = grid.tiles.flatMap((tile, at) =>
      tile?.state === "covered" ? [{ at, golden: tile.golden }] : []
    );
    const free = covered.filter(({ at }) => !silent.has(at));
    const wanted = free.find(({ golden }) => golden === (move === "golden"));
    return (wanted ?? free[0] ?? covered[0])!.at;
  };

  /** No tile is left but those that square 166 may have saved from. */
  const isStuck = (): boolean =>
    state!.turn.revealed > 0 &&
    !grid.tiles.some((tile, at) => isCovered(tile) && !silent.has(at));

  /** Whether a tile may stay covered though it was clicked. A Golden Tile is
   *  never a Depth Charge. How many saves are left is never sure, as a lost
   *  click looks the same, so the count does not matter here. */
  const maySave = (at: number): boolean => {
    const tile = grid.tiles[at];
    return (
      !state!.turn.clicked &&
      kit.squareSaves > 0 &&
      tile?.state === "covered" &&
      !tile.golden
    );
  };

  /** What a Depth Charge took, once the lives show it. When both read and
   *  stay as they were, a late click on the button had shown it. */
  const tookOf = async (): Promise<"block" | "life" | "nothing"> => {
    const { lives, blocks } = state!;
    const seen = (read: GridRead): "block" | "life" | null =>
      read.lives !== null && read.lives < lives
        ? "life"
        : read.blocks !== null && read.blocks < blocks
          ? "block"
          : null;
    const read = await until(SHOWS_MS, see, (last) => seen(last) !== null);
    if (read.lives === lives && read.blocks === blocks) {
      return "nothing";
    }
    return seen(read) ?? (blocks > 0 ? "block" : "life");
  };

  /** Notes a Depth Charge that the button showed. */
  const noteShown = (at: number | null, broke: boolean): void => {
    if (!hasChargeLeft()) {
      moreCharges(1);
    }
    const known = at !== null && isSaved && silent.has(at);
    note({ move: "button", at, broke, known });
    if (at !== null) {
      isSaved &&= !silent.has(at);
      silent.delete(at);
    }
  };

  /** Notes a tile that is open now and no Depth Charge. */
  const noteTile = (
    at: number,
    { tile, blueCrown }: Extract<TileRead, { state: "revealed" }>,
    covered: TileRead | null
  ): void => {
    silent.delete(at);
    note({
      move: "tile",
      at,
      tile,
      blueCrown,
      golden: covered?.state === "covered" && covered.golden,
    });
  };

  /** Tiles that were covered and are open now. */
  const openedIn = (tiles: GridRead["tiles"]) =>
    tiles.flatMap((tile, i) =>
      tile?.state === "revealed" && isCovered(grid.tiles[i])
        ? [{ i, tile, covered: grid.tiles[i]! }]
        : []
    );

  /** Notes a Depth Charge that a click opened; true when it ended the Turn. */
  const noteCharge = (at: number, took: "block" | "life"): boolean => {
    if (!hasChargeLeft()) {
      moreCharges(1);
    }
    // The screen says what it took, whatever Blocks the rules had left
    state!.blocks = took === "block" ? Math.max(1, state!.blocks) : 0;
    note({
      move: "depthCharge",
      at,
      took,
      known: isSaved && silent.has(at),
    });
    isSaved &&= !silent.has(at);
    silent.delete(at);
    return took === "life";
  };

  const hasChargeLeft = (): boolean => state!.turn.depthCharges > 0;

  /** More Depth Charges than the rules say: the higher number counts on. */
  const moreCharges = (by: number): void => {
    kit = { ...kit, depthCharges: kit.depthCharges + by };
    state!.turn.depthCharges += by;
    turnNow().start.turn.depthCharges += by;
    log(
      "warn",
      `more Depth Charges than expected: ${kit.depthCharges} a Turn from now on`
    );
  };

  /** Clicks one tile, and sees what became of it; "life" ends the Turn. */
  const clickTile = async (
    move: Extract<Move, "golden" | "plain">
  ): Promise<"goes on" | "life"> => {
    let at = pick(move);
    let after: GridRead = grid;
    let lostLife = false;
    const rects = tileRects(size);
    const look = async (): Promise<boolean> => {
      after = await see();
      lostLife = after.lives !== null && after.lives < state!.lives;
      const isNew = after.tiles.some(
        (tile, i) => isOpen(tile) && isCovered(grid.tiles[i])
      );
      return lostLife || (isNew && !after.tiles.includes(null));
    };
    const lookLong = () => until(SHOWS_MS, look, (isDone) => isDone);
    /** It is no cover any more, and what it is does not read. */
    const isUnread = async (): Promise<boolean> => {
      if (after.tiles[at] === null && (await closeLava())) {
        await lookLong();
      }
      return (
        after.tiles[at] !== undefined &&
        !isCovered(after.tiles[at]) &&
        count(after.tiles, (tile) => tile === null) <=
          MOST_UNREAD * after.tiles.length
      );
    };
    const clicks = await send(
      "a tile",
      () => {
        pending = at;
        remember();
        const { x, y, width, height } = rects[at]!;
        return { x: x + width / 2, y: y + height / 2 };
      },
      look,
      {
        isUnread,
        onNothing: () => {
          if (isCovered(after.tiles[at]) && maySave(at)) {
            silent.add(at);
            log(
              "info",
              `tile ${at + 1} stays covered: square 166 may have saved, so another one is clicked`
            );
          }
          at = pick(move);
        },
      }
    );
    if (clicks > 1 && !lostLife) {
      await wait(LATE_ONE_MS);
      await lookLong();
    }
    pending = null;
    return settleTile(at, after, lostLife);
  };

  /** Tiles that were read again and again and tell nothing: the lives and
   *  Blocks say whether the clicked one was a Depth Charge. */
  const giveUpUnread = async (at: number, after: GridRead): Promise<void> => {
    const lost = after.tiles.flatMap((tile, i) => (tile === null ? [i] : []));
    for (const i of lost) {
      const isBlockGone =
        i === at && after.blocks !== null && after.blocks < state!.blocks;
      unread.set(i, {
        state: "revealed",
        tile: isBlockGone ? DEPTH_CHARGE : null,
        blueCrown: false,
      });
      log(
        "warn",
        `tile ${i + 1} cannot be read: ${isBlockGone ? "a Block went, so it was a Depth Charge" : "it counts as open and adds nothing"}`
      );
    }
    if (lost.length > 0) {
      await keepFrame("tile-unread");
    }
  };

  /** Lays what a click opened over the state. */
  const settleTile = async (
    at: number,
    after: GridRead,
    lostLife: boolean
  ): Promise<"goes on" | "life"> => {
    if (!lostLife) {
      await giveUpUnread(at, after);
    }
    const tiles = after.tiles.map(
      (tile, i) => tile ?? unread.get(i) ?? grid.tiles[i]!
    );
    const opened = openedIn(tiles);
    // Another tile answered: what stayed silent before it was saved
    const first = [...silent].find((i) => !opened.some((o) => o.i === i));
    if (first !== undefined && !state!.turn.clicked && state!.squareSaves > 0) {
      note({ move: "saved", at: first });
      isSaved = true;
    }
    grid = { ...after, tiles };
    for (const { i, tile, covered } of opened) {
      if (tile.tile !== DEPTH_CHARGE) {
        noteTile(i, tile, covered);
        continue;
      }
      const took = lostLife ? "life" : await tookOf();
      if (took === "nothing") {
        noteShown(i, state!.turn.buttonBroke);
      } else if (noteCharge(i, took)) {
        remember(true);
        return "life";
      }
    }
    if (lostLife) {
      // The tile was not read before the Turn was over
      noteCharge(at, "life");
      remember(true);
      return "life";
    }
    remember();
    return "goes on";
  };

  // ── The rest of a Turn ───────────────────────────────────────────────────

  const pressButton = async (): Promise<void> => {
    const charges = count(grid.tiles, isCharge);
    let after = grid;
    let button = null as CountersRead["button"];
    const look = async (): Promise<boolean> => {
      after = await see();
      ({ button } = await readCounters(screen, setup()));
      if (button?.broke === true) {
        // The click may have landed between the two reads
        after = await see();
      }
      return (
        button !== null &&
        !after.tiles.includes(null) &&
        (button.broke || count(after.tiles, isCharge) > charges)
      );
    };
    const clicks = await send(
      "the button that shows a Depth Charge",
      () => {
        remember();
        return CHARGE_BUTTON_POINT;
      },
      look
    );
    if (clicks > 1) {
      await wait(LATE_ONE_MS);
      await until(SHOWS_MS, look, (isDone) => isDone);
    }
    const opened = openedIn(after.tiles);
    const shown = opened.filter(({ tile }) => isCharge(tile));
    const broke = button?.broke ?? state!.turn.buttonBroke;
    shown.forEach(({ i }, n) =>
      // Only the last one can have broken it
      noteShown(i, broke && n === shown.length - 1)
    );
    if (shown.length === 0) {
      noteShown(null, broke);
    }
    for (const { i, tile, covered } of opened) {
      if (!isCharge(tile)) {
        noteTile(i, tile, covered);
      }
    }
    state!.buttonUses = button?.uses ?? Math.max(0, state!.buttonUses);
    grid = after;
    remember();
  };

  const attack = async (): Promise<void> => {
    const before = grid.tiles;
    await send(
      "ATTACK",
      () => {
        remember();
        return ATTACK_POINT;
      },
      async () => {
        const hp = await readHp(screen);
        if (hp === "none" || (hp !== null && hp.value < hpShown)) {
          return true;
        }
        const { tiles } = await see();
        const changed = tiles.filter(
          (tile, i) => isOpen(before[i]) && !isOpen(tile)
        ).length;
        return changed > 0 && changed >= count(before, isOpen);
      }
    );
    remember(true);
  };

  /**
   * Waits for a Turn that takes clicks, or for the end of the game.
   * @param after - What ended the Turn before; null when there was none, and
   *   then a Turn in the middle will do.
   */
  const nextTurn = async (
    after: Before | null
  ): Promise<GameEnd | "turn" | "none"> => {
    const deadline = now() + DEAL_MS;
    let covered = 0;
    let noHp = 0;
    let noLife = 0;
    let noGame = 0;
    let fewSince: number | null = null;
    let lavaAt = after === null ? now() : now() + DEAL_IS_LATE_MS;
    for (;;) {
      if (now() >= lavaAt) {
        // It can lie over tiles of a high grid too
        await closeLava();
        lavaAt = deadline + 1;
      }
      const isLast = now() >= deadline;
      const read = await see();
      noLife = read.lives === 0 && after !== "start" ? noLife + 1 : 0;
      if (noLife >= 2) {
        return "lost";
      }
      covered = areAllCovered(read.tiles) ? covered + 1 : 0;
      const missing = count(read.tiles, (tile) => tile === null);
      if (covered === 0 && after !== "life" && after !== "start") {
        noHp = (await readHp(screen)) === "none" ? noHp + 1 : 0;
        if (noHp >= 2) {
          return "won";
        }
      }
      if (
        covered >= 2 ||
        (after === null && missing === 0 && covered === 0 && noHp === 0)
      ) {
        grid = read;
        return "turn";
      }
      if (covered === 0) {
        // What still flies away is over soon; then something covers it
        const isFew = missing <= MOST_UNREAD * read.tiles.length;
        fewSince = after === null && isFew ? (fewSince ?? now()) : null;
        if (fewSince !== null && now() - fewSince >= FLIES_MS) {
          read.tiles.forEach((tile, i) => {
            if (tile === null) {
              unread.set(i, {
                state: "revealed",
                tile: null,
                blueCrown: false,
              });
            }
          });
          log("warn", `${missing} tiles cannot be read: they count as open`);
          await keepFrame("tile-unread");
          fewSince = null;
          continue;
        }
        noGame = (await isGameStanding(screen)) === false ? noGame + 1 : 0;
        if (noGame >= 2) {
          return "closed";
        }
      }
      if (isLast) {
        return "none";
      }
      await wait(POLL_MS);
    }
  };

  /** What cannot be read is taken from the Turn before, else at its worst. */
  const filled = async (): Promise<{
    grid: GridRead;
    counters: CountersRead;
  }> => {
    const readAll = async () => {
      grid = {
        ...grid,
        ...(grid.lives === null || grid.blocks === null ? await see() : {}),
      };
      return { grid, counters: await readCounters(screen, setup()) };
    };
    const missing = ({
      grid: g,
      counters,
    }: Awaited<ReturnType<typeof readAll>>) =>
      Object.entries({ lives: g.lives, Blocks: g.blocks, ...counters }).flatMap(
        ([name, value]) => (value === null || value === "none" ? [name] : [])
      );
    const read = await until(
      SHOWS_MS,
      readAll,
      (answer) => missing(answer).length === 0
    );
    const names = missing(read);
    if (names.length > 0) {
      log(
        "warn",
        `not read: ${names.join(", ")}. The game goes on with what is known from before`
      );
      await keepFrame("unread");
    }
    const { counters } = read;
    const golden = count(
      read.grid.tiles,
      (tile) => tile?.state === "covered" && tile.golden
    );
    const hp =
      counters.hp === null || counters.hp === "none"
        ? {
            value: state === null ? opponentHp(opponent) : hpShown,
            step: 1,
          }
        : counters.hp;
    return {
      grid: {
        tiles: read.grid.tiles,
        lives: read.grid.lives ?? state?.lives ?? 1,
        blocks: read.grid.blocks ?? state?.blocks ?? 0,
      },
      counters: {
        goldenTiles: counters.goldenTiles ?? state?.goldenTiles ?? golden,
        button: counters.button ?? {
          uses: state?.buttonUses ?? 0,
          broke: false,
        },
        additive: counters.additive ?? state?.additive ?? 0,
        blueCrowns: counters.blueCrowns ?? state?.blueCrowns ?? 0,
        crowns: counters.crowns ?? 0,
        hp,
      },
    };
  };

  /** What is remembered of this very game, or null: its HP and lives only go
   *  down. */
  const rememberedIf = (hp: number, lives: number): RememberedGame | null => {
    const before = memory.game();
    return before !== null && hp <= before.hp && lives <= before.lives
      ? before
      : null;
  };

  /** The first look at a game that stands. */
  const takeOver = (read: { grid: GridRead; counters: CountersRead }): void => {
    const hp = (read.counters.hp as { value: number }).value;
    const lives = read.grid.lives!;
    const before = rememberedIf(hp, lives);
    // The Save can be from before the last win, and an HP never goes up
    const first = before?.opponent ?? account.opponent ?? 0;
    opponent = first;
    while (opponent < OPPONENTS.length - 1 && opponentHp(opponent) * 1.5 < hp) {
      opponent++;
    }
    ({ grid: size, kit } = account.setup(opponent));
    kit = {
      ...kit,
      depthCharges: Math.max(kit.depthCharges, before?.depthCharges ?? 0),
    };
    if (before === null && started !== null) {
      hits = createHitCheck([
        [
          NO_TURN,
          { baseDamage: started.baseDamage, error: 1 / started.baseDamage },
        ],
      ]);
    }
    if (before === null) {
      isWhole =
        lives === kit.lives &&
        read.grid.blocks === kit.blocks &&
        Math.abs(hp / opponentHp(opponent) - 1) <= FULL_HP;
      log(
        "info",
        started !== null
          ? "the game is dealt: base damage and Depth Charges are those of the tabs"
          : account.baseDamage === null
            ? "nothing is remembered of this game: base damage comes from its first Hit"
            : "nothing is remembered of this game: base damage and Depth Charges come from the Save, until the first Hit shows"
      );
    } else {
      const isSame = isSameTurn(before, hp, read.grid);
      // An attack that was not followed to its end was not compared
      isWhole = before.isWhole && hp === before.hp;
      turnCount = before.turns - (isSame ? 1 : 0);
      hits = createHitCheck(before.hits);
      log("info", "the app remembers this game: it goes on where it stood");
    }
    const measured = before?.measured ?? null;
    base =
      measured === null
        ? {
            value:
              started?.baseDamage ??
              account.baseDamage ??
              hp / GUESSED_TURNS_HP,
            isMeasured: started !== null,
          }
        : { value: measured.baseDamage, isMeasured: true };
    if (account.assumed.cuts && before === null && started === null) {
      log(
        "warn",
        `the Save does not say all that cuts Depth Charges: ${kit.depthCharges} a Turn are assumed`
      );
    }
  };

  const isSameTurn = (
    before: RememberedGame,
    hp: number,
    read: GridRead
  ): boolean =>
    hp === before.hp &&
    read.lives === before.lives &&
    before.turn.open !== null &&
    count(read.tiles, isOpen) >= before.turn.open;

  /** The state a Turn starts with, from the screen and what it does not show. */
  const beginTurn = async (): Promise<void> => {
    const isFirst = state === null;
    await closeLava();
    const read = await filled();
    const hp = (read.counters.hp as { value: number }).value;
    await noteFall(hp);
    let before: RememberedGame | null = null;
    if (isFirst) {
      const remembered = rememberedIf(hp, read.grid.lives!);
      before =
        remembered !== null && isSameTurn(remembered, hp, read.grid)
          ? remembered
          : null;
      takeOver(read);
    }
    const seenCharges = count(read.grid.tiles, isCharge);
    if (seenCharges > kit.depthCharges) {
      kit = { ...kit, depthCharges: seenCharges };
      log(
        "warn",
        `more Depth Charges than expected: ${seenCharges} a Turn from now on`
      );
    }
    silent = new Set(before?.turn.silent);
    isSaved = before?.turn.isSaved ?? false;
    unread = isFirst
      ? new Map([...unread, ...(before?.turn.unread ?? [])])
      : new Map();
    const last = before?.turn.pending ?? null;
    // A Depth Charge alone may have come from the button
    const clicked =
      before?.turn.clicked === true ||
      (last !== null && isOpen(read.grid.tiles[last])) ||
      read.grid.tiles.some((tile) => isOpen(tile) && !isCharge(tile));
    const squareSaves =
      state?.squareSaves ??
      rememberedIf(hp, read.grid.lives!)?.squareSaves ??
      kit.squareSaves;
    if (
      last !== null &&
      !clicked &&
      kit.squareSaves > 0 &&
      isCovered(read.grid.tiles[last])
    ) {
      silent.add(last);
    }
    const made = gameOnScreen(kit, read.grid, read.counters, {
      baseDamage: base.value,
      squareSaves,
      knownDepthCharges: isSaved ? 1 : 0,
      buttonUses: before?.turn.buttonUses ?? 0,
      buttonPresses: before?.turn.buttonPresses ?? 0,
      clicked,
    });
    if ("unread" in made) {
      throw new Error(
        `the Minehead game cannot be played on: not read ${made.unread.join(", ")}`
      );
    }
    state = made.game;
    ({ grid } = read);
    hpShown = hp;
    turnCount++;
    pending = null;
    record ??= {
      start: now(),
      end: now(),
      opponent,
      kit,
      baseDamage: base.value,
      hp,
      takenOver: started === null,
      chance: started?.chance ?? null,
      expected: started?.expected ?? null,
      result: "stands",
      confirmed: false,
      sentAgain: 0,
      turns: [],
    };
    remember();
    tellStands();
  };

  /** The second source of the last Hit: the fall of the HP. */
  const noteFall = async (hp: number): Promise<void> => {
    const last = record?.turns.at(-1);
    if (last?.end !== "attack" || last.hit === null) {
      return;
    }
    const fell = hpShown - hp;
    last.fell = fell;
    last.hp = hp;
    const { shown, worked } = last.hit;
    if (byFall !== null) {
      const { turn, dealt } = byFall;
      byFall = null;
      if (fell > 0) {
        hpShown = hp;
        await judge(
          // Both numbers of HP are cut to whole ones
          { baseDamage: fell / dealt, error: 2 / fell },
          {
            turn,
            counts: true,
            text: `the HP fell by ${whole(fell)}, ${whole(worked)} worked out`,
          }
        );
      }
    } else if (
      shown !== null &&
      Math.abs(fell - shown) > 1 + 0.01 * Math.abs(shown)
    ) {
      log(
        "warn",
        `the HP fell by ${whole(fell)}, and the Hit was ${whole(shown)}`
      );
    }
  };

  const askRule = (): Promise<PlayRule> => planning.playRule(kit, state!);

  const logTurn = (): void => {
    const { rule, moves, end, hit: dealt } = turnNow();
    const opened = moves.map(moveText).join(" ");
    const how =
      end === "life"
        ? "a Depth Charge took a life"
        : end === "cut"
          ? "stopped in it"
          : `Hit ${dealt!.shown === null ? "not read" : whole(dealt!.shown)}, worked out ${whole(dealt!.worked)}`;
    log(
      "info",
      `Turn ${turnCount}: attack after ${rule.attackAfter}${rule.spendBlock ? ", Block spent" : ""}${rule.goldenFirst ? ", Golden Tiles first" : ""}, button ${rule.button}; opened ${opened === "" ? "nothing" : opened}; ${how}; HP ${whole(hpShown)} before it, ${state!.lives} lives`
    );
  };

  /** Plays the Turn that stands; what ended it. */
  const playTurn = async (): Promise<"attack" | "life"> => {
    if (!base.isMeasured && hit(kit, state!) > 0) {
      await compareHit(false);
    }
    let rule = await askRule();
    const turn: PlayedTurn = {
      start: { ...state!, turn: { ...state!.turn } },
      rule,
      moves: [],
      end: "cut",
      hit: null,
      fell: null,
      hp: null,
      lives: state!.lives,
    };
    record!.turns.push(turn);
    const askAgain = async (): Promise<void> => {
      rule = await askRule();
      turn.rule = rule;
      // The Turn is kept in the base damage it is counted in from now on
      turn.start.hp = state!.hp;
    };
    for (;;) {
      const move = nextMove(kit, state!, rule);
      if (move === "attack" || isStuck()) {
        const { shown, isOther } = await compareHit(true);
        if (isOther) {
          await askAgain();
          if (!isStuck() && nextMove(kit, state!, rule) !== "attack") {
            continue;
          }
        }
        turn.hit = { worked: hit(kit, state!) * base.value, shown };
        await attack();
        turn.end = "attack";
        return "attack";
      }
      if (move === "button") {
        await pressButton();
        continue;
      }
      if ((await clickTile(move)) === "life") {
        turn.end = "life";
        turn.lives = state!.lives;
        // A stop before the next Turn shows what is kept here
        tellStands();
        return "life";
      }
      if (!base.isMeasured && hit(kit, state!) > 0) {
        if ((await compareHit(false)).isOther) {
          await askAgain();
        }
      }
    }
  };

  const ended = (end: GameEnd): GameEnd => {
    const seen = record;
    if (seen !== null) {
      seen.result = end === "closed" ? "unknown" : end;
      const last = seen.turns.at(-1);
      if (end === "won" && last !== undefined) {
        last.hp = 0;
      }
    }
    if (
      isWhole &&
      byFall === null &&
      hits.all().some(([turn]) => turn !== NO_TURN) &&
      hits.off() === 0 &&
      memory.buyingStoppedAt() !== null
    ) {
      log("info", "a whole game fitted the rules: buying is allowed again");
      memory.allowBuying();
    }
    return end;
  };

  return {
    /** Plays the game that stands, or was just started, to its end. */
    toEnd: async (): Promise<GameEnd> => {
      let after: Before | null = started === null ? null : "start";
      for (;;) {
        const next = await nextTurn(after);
        if (next === "none") {
          await keepFrame("no-turn");
          throw new Error(
            after === null
              ? "the tiles do not read where the Save says they are, so nothing was clicked: the Minehead game stands"
              : "no new Turn came: the Minehead game stands"
          );
        }
        if (next !== "turn") {
          return ended(next);
        }
        await beginTurn();
        const before = record!.turns.length;
        try {
          after = await playTurn();
        } finally {
          if (record!.turns.length > before) {
            logTurn();
          }
        }
      }
    },
    /** What was played so far; null before the first Turn. */
    played: (): PlayedGame | null =>
      record === null
        ? null
        : { ...record, end: now(), kit, baseDamage: base.value },
    opponent: () => opponent,
    /** Publishes how the game stands now. */
    tellStands,
  } as const;
};

export type GamePlayer = ReturnType<typeof createGamePlayer>;
