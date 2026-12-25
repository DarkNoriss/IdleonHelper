// The `play` mode (#569): from the character's map to the World 7 town, all
// daily tries one after another, and back. It buys nothing. Every number a
// game is started by is read from the tabs; without one of them no try is
// spent.

import { triesLeftNow } from "@/shared/minehead/due";
import { startGame } from "@/shared/minehead/game";
import { OPPONENTS } from "@/shared/minehead/tables";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { NEWER_SAVE_MS } from "../../_shared/away/away";
import {
  type AwayDeps,
  goAway,
  type Journey,
} from "../../_shared/away/go-away";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { reachState } from "../../_shared/reach-state";
import { lookForGame } from "../../_shared/unfinished-game";
import { type FinishDeps, finishGame, playToEnd } from "./finish";
import {
  bringTab,
  closeScreen,
  endByOpponent,
  type GameResult,
  openScreen,
  reopenAfterGame,
  TAB_READS_MS,
  until,
} from "./game-end";
import { createGamePlayer, type GameEnd } from "./game-player";
import { isGameStanding } from "./game-screen";
import type { LeftCharacter } from "./left-character";
import type { MineheadSavedNow } from "./minehead-account";
import type { MineheadPlanning } from "./planning-thread";
import {
  isStartShown,
  readOpponentTab,
  readUpgradesTab,
  START_POINT,
} from "./tab-numbers";

export type PlayDeps = Omit<FinishDeps, "account" | "planning"> &
  AwayDeps & {
    save: RunSave;
    account: () => MineheadSavedNow | string;
    planning: () => Pick<MineheadPlanning, "forGame" | "chance">;
    /** The character in play and where it is by a Save, or why the Save does
     *  not say. */
    savedOf: (
      snapshot: SaveSnapshot
    ) => { character: number; whereabouts: Whereabouts } | string;
    /** What a Run does first after one that was cut off; null when it ends
     *  there. */
    beforeMode: () => Promise<BackFromBefore | null>;
    /** The character that a stopped Run left off its map. */
    left: LeftCharacter;
  };

/** After so long a Run starts no new game: the other Scripts wait. */
const NEW_GAMES_MS = 10 * 60_000;
const CLICK = { holdTime: 80 };

const NO_TRY = "no try left today";
const ALL_BEATEN = `all ${OPPONENTS.length} Opponents are beaten`;

/** What the tabs show before START. */
type Shown = {
  opponent: number;
  hp: number;
  serverHp: number | null;
  depthCharges: number;
  triesLeft: number;
  lives: number;
  baseDamage: number;
  currencyPerHour: number | null;
};

const whole = (n: number): string => Math.round(n).toLocaleString("en-US");

export const playAll = async (deps: PlayDeps): Promise<void> => {
  const { log, now } = deps;
  const startedAt = now();
  await finishGame({
    ...deps,
    planning: () => deps.planning().forGame(),
  });
  const before = await deps.beforeMode();
  if (before === null) {
    return;
  }
  const journey = journeyOf(deps, before);
  const reason = typeof journey === "string" ? journey : nothingToPlay(deps);
  if (reason !== null) {
    log("info", `no game is played: ${reason}`);
  }
  if (
    typeof journey === "string" ||
    (reason !== null && !isLeft(deps, journey.character))
  ) {
    return;
  }
  const stays = await goAway({ ...deps, ...before }, journey, async (away) => {
    if (nothingToPlay(deps) !== null) {
      return;
    }
    await away.goToTown();
    await playInTown(deps, startedAt);
  });
  if (stays !== null) {
    log("warn", `no game is played: ${stays}`);
  }
};

/** Whether an earlier Run left this character off its map: then it is brought
 *  back also with nothing to play. */
const isLeft = ({ left }: PlayDeps, character: number): boolean =>
  left.get()?.character === character;

/** Why no game can be started, by what is known without a look; null when one
 *  can. */
const nothingToPlay = ({ account, memory }: PlayDeps): string | null => {
  const saved = account();
  if (typeof saved === "string") {
    return saved;
  }
  if (saved.open === false) {
    return "Minehead is not open yet";
  }
  if (saved.isAllBeaten) {
    return ALL_BEATEN;
  }
  const left = triesLeftNow(saved.triesLeft, memory.triesSeen());
  return left !== null && left <= 0 ? NO_TRY : null;
};

/** The way there and back, by the newest Save; or why it is not known. */
const journeyOf = (
  deps: PlayDeps,
  { broughtTo }: BackFromBefore
): Journey | string => {
  const { save, savedOf } = deps;
  const saved = () => {
    const latest = save.latest();
    return latest === null
      ? "there is no Save yet, sign in to sync one"
      : savedOf(latest);
  };
  const first = saved();
  if (typeof first === "string") {
    return first;
  }
  const { character } = first;
  let last = first.whereabouts;
  return {
    character,
    whereabouts: () => {
      const newest = saved();
      if (typeof newest !== "string") {
        if (newest.character !== character) {
          throw new Error("another character is active now");
        }
        last = newest.whereabouts;
      }
      // No Save may show yet where this Run brought it
      return broughtTo === undefined
        ? last
        : { ...last, currentMap: broughtTo };
    },
    newerSave: async (timeoutMs) =>
      (await save.waitForNewer(save.latest()?.receivedAt ?? 0, {
        timeoutMs,
      })) !== null,
    changed: isLeft(deps, character) ? undefined : () => nothingToPlay(deps),
    stranded: deps.left.get(),
    onStranded: deps.left.set,
  };
};

const savedLives = (deps: PlayDeps, opponent: number): number | null => {
  const account = deps.account();
  return typeof account === "string" ? null : account.setup(opponent).kit.lives;
};

/** Plays until there is a reason to stop, with the character in the town. */
const playInTown = async (deps: PlayDeps, startedAt: number): Promise<void> => {
  const { log, now } = deps;
  const ends = { won: 0, lost: 0, unknown: 0 };
  /** By the Opponent, when a Turn had more than the tab says. */
  const chargesSeen = new Map<number, number>();
  let hasWaited = false;
  const over = (why: string): void => {
    const games = ends.won + ends.lost + ends.unknown;
    log(
      "info",
      `${games} Minehead ${games === 1 ? "game" : "games"} played, ${ends.won} won and ${ends.lost} lost${ends.unknown > 0 ? `, ${ends.unknown} with an end that was not seen` : ""}: ${why}`
    );
  };

  const why = await openScreen(deps, true);
  if (why !== null) {
    throw new Error(`no game was started: ${why}`);
  }
  for (;;) {
    if (now() - startedAt >= NEW_GAMES_MS) {
      over(`no new game is started after ${NEW_GAMES_MS / 60_000} minutes`);
      return;
    }
    const shown = await readForStart(deps);
    if (shown === "no try") {
      over(NO_TRY);
      return;
    }
    if (!hasWaited && savedLives(deps, shown.opponent) !== shown.lives) {
      hasWaited = true;
      log(
        "info",
        "the lives on the screen are not those of the Save, so an upgrade may have been bought since: wait for a newer Save, which has the size of the grid too"
      );
      await deps.save.waitForNewer(deps.save.latest()?.receivedAt ?? 0, {
        timeoutMs: NEWER_SAVE_MS,
      });
    }
    const result = await playOne(deps, shown, chargesSeen);
    ends[result ?? "unknown"]++;
    if (result === "won" && shown.opponent === OPPONENTS.length - 1) {
      over(ALL_BEATEN);
      return;
    }
  }
};

// ── The tabs ─────────────────────────────────────────────────────────────────

const areAll = (numbers: object): boolean =>
  !Object.values(numbers).includes(null);

/** The Opponent tab, asked again while something needed does not read. */
const lookAtOpponent = async (deps: PlayDeps) => {
  if (!(await bringTab(deps, "opponents"))) {
    return null;
  }
  const read = await until(
    deps,
    TAB_READS_MS,
    () => readOpponentTab(deps.game),
    ({ opponent, hp, depthCharges, triesLeft }) =>
      areAll({ opponent, hp, depthCharges, triesLeft })
  );
  if (read.triesLeft !== null) {
    deps.sawTries(read.triesLeft);
  }
  return read;
};

/** What a game is started by, or what of it does not read. It ends with the
 *  Opponent tab in front. */
const readTabs = async (
  deps: PlayDeps
): Promise<Shown | "no try" | { unread: string[]; areNumbers?: true }> => {
  const first = await lookAtOpponent(deps);
  if (first === null) {
    return { unread: ["the Opponent tab"] };
  }
  if (first.triesLeft === 0) {
    return "no try";
  }
  if (!(await bringTab(deps, "upgrades"))) {
    return { unread: ["the Upgrades tab"] };
  }
  const upgrades = await until(
    deps,
    TAB_READS_MS,
    () => readUpgradesTab(deps.game),
    areAll
  );
  const last = await lookAtOpponent(deps);
  if (last === null) {
    return { unread: ["the Opponent tab"] };
  }
  const { opponent, hp, serverHp, depthCharges, triesLeft } = last;
  const { lives, baseDamage, currencyPerHour } = upgrades;
  if (triesLeft === 0) {
    return "no try";
  }
  const needed = {
    HP: hp,
    "which Opponent has that HP": opponent,
    "Depth Charges": depthCharges,
    "tries left": triesLeft,
    lives,
    "base damage": baseDamage,
  };
  const unread = Object.entries(needed).flatMap(([name, value]) =>
    value === null ? [name] : []
  );
  return unread.length > 0
    ? { unread, areNumbers: true }
    : {
        opponent: opponent!,
        hp: hp!,
        serverHp,
        depthCharges: depthCharges!,
        triesLeft: triesLeft!,
        lives: lives!,
        baseDamage: baseDamage!,
        currencyPerHour,
      };
};

/** Reads the tabs, once more with the screen opened anew; throws when they
 *  still do not read, with no try spent. */
const readForStart = async (deps: PlayDeps): Promise<Shown | "no try"> => {
  const { log, keepFrame, memory } = deps;
  const first = await readTabs(deps);
  if (first === "no try") {
    return first;
  }
  if (!("unread" in first)) {
    memory.couldRead();
    return first;
  }
  log(
    "warn",
    `not read: ${first.unread.join(", ")}. The screen is opened once more`
  );
  await closeScreen(deps);
  const why = await openScreen(deps);
  const second = why === null ? await readTabs(deps) : { unread: [why] };
  if (second === "no try") {
    return second;
  }
  if (!("unread" in second)) {
    memory.couldRead();
    return second;
  }
  if ("areNumbers" in second) {
    const account = deps.account();
    memory.couldNotRead(second.unread, {
      at: deps.now(),
      reset: typeof account === "string" ? null : account.reset,
    });
  }
  await keepFrame("tabs-unread");
  throw new Error(
    `no game was started, as a number it needs cannot be read: ${second.unread.join(", ")}`
  );
};

// ── One game ─────────────────────────────────────────────────────────────────

/** START, until a game stands; throws when none comes. */
const pressStart = async (deps: PlayDeps): Promise<void> => {
  const { game, keepFrame } = deps;
  const { answer, clicks } = await reachState(deps, {
    read: async () =>
      (await isGameStanding(game)) === true
        ? "game"
        : (await isStartShown(game))
          ? "start"
          : null,
    isThere: (state) => state === "game",
    from: "start",
    click: START_POINT,
    options: CLICK,
  });
  if (answer === "there") {
    return;
  }
  const stands = clicks === 0 ? false : await lookForGame(deps);
  if (stands === true) {
    return;
  }
  if (stands === false) {
    deps.memory.saw(false, deps.now());
  }
  await keepFrame("no-start");
  throw new Error(
    clicks === 0
      ? "START does not show, so it was not clicked"
      : stands === false
        ? `START was clicked ${clicks} times and no Minehead game came`
        : "START was clicked, and it cannot be told whether a Minehead game stands"
  );
};

/** Plays one game; how it ended by the Opponent tab, null when that did not
 *  tell. */
const playOne = async (
  deps: PlayDeps,
  shown: Shown,
  chargesSeen: Map<number, number>
): Promise<"won" | "lost" | null> => {
  const { log, memory, now, save, savedOf } = deps;
  const { opponent, hp, triesLeft, lives, baseDamage } = shown;
  const account = deps.account();
  if (typeof account === "string") {
    throw new Error(`no game was started: ${account}`);
  }
  const latest = save.latest();
  const saved = latest === null ? null : savedOf(latest);
  if (saved !== null && typeof saved !== "string") {
    memory.measure({
      seenAt: now(),
      character: saved.character,
      baseDamage,
      currencyPerHour: shown.currencyPerHour,
      serverHp: shown.serverHp,
      // Only a row of the Upgrades tab shows a cost
      serverCost: null,
      account: account.upgrades,
    });
  }

  const setup = account.setup(opponent);
  if (setup.kit.lives !== lives) {
    log(
      "warn",
      `the screen shows ${lives} lives and the Save gives ${setup.kit.lives}: those of the screen count`
    );
  }
  const depthCharges = Math.max(
    shown.depthCharges,
    chargesSeen.get(opponent) ?? 0
  );
  const kit = { ...setup.kit, lives, depthCharges };
  const planning = deps.planning();
  const rules = planning.forGame();
  const hpInBase = hp / baseDamage;
  // Both before START: without the planning worker no try is spent
  const { chance } = await planning.chance(kit, hpInBase);
  await rules.playRule(kit, startGame(kit, hpInBase));
  log(
    "info",
    `START against Opponent ${opponent + 1}: ${whole(hp)} HP, ${depthCharges} Depth Charges, ${lives} lives, base damage ${whole(baseDamage)}, ${triesLeft} tries left; chance to win ${(100 * chance).toFixed(1)}%, modelled`
  );

  // What is remembered is of a game that is over
  memory.forgetGame();
  memory.pressesStart();
  await pressStart(deps);
  memory.saw(true, now());
  deps.sawTries(triesLeft - 1);
  const player = createGamePlayer(
    { ...deps, planning: rules },
    { ...account, opponent, setup: () => ({ ...setup, kit }) },
    { baseDamage, chance }
  );
  const result = await playToEnd(deps, player, (end) =>
    resultOf(deps, shown, end)
  );
  chargesSeen.set(
    opponent,
    Math.max(depthCharges, player.played()?.kit.depthCharges ?? 0)
  );
  return result;
};

/** How the game ended by the Opponent tab, which stays open. */
const resultOf = async (
  deps: PlayDeps,
  { opponent, triesLeft }: Shown,
  end: GameEnd
): Promise<GameResult> => {
  const why = await reopenAfterGame(deps);
  if (why !== null) {
    return { why };
  }
  const tab = await lookAtOpponent(deps);
  if (
    opponent === OPPONENTS.length - 1 &&
    tab?.opponent === opponent &&
    tab.triesLeft !== null
  ) {
    // The last one stays also after a win, which gives the try back
    const byTries = tab.triesLeft >= triesLeft ? "won" : "lost";
    if (byTries === end) {
      return byTries;
    }
  }
  return endByOpponent(opponent, tab?.opponent ?? null);
};
