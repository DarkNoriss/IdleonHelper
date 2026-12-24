// The way from the main menu back to the character the game froze with (#461):
// pick it at its place, compare the name on the panel, and press Play only on
// the right one. It goes on from any main menu, also one found much later or
// one where the player has picked somebody.
//
// A second click on a picked character presses Play (game code), so a click
// that seems lost is never just sent again, against the rule for lost input
// (docs/game-input.md). A place is clicked only while its character's feet are
// on the Frame: the picked one and an empty place show none.

import type { Game } from "../game/game";
import type { GameControl } from "../game/game-control";
import {
  clickPlay,
  clickSlot,
  lookAtMainMenu,
  PAGE_TURN_MS,
  pageBack,
  pageNext,
  PLACES_PER_PAGE,
  pageOf,
  slotOf,
} from "../scripts/game-nav/main-menu";
import { type CancellationToken, delay } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import type { KeptCharacter } from "./kept-character";

/** From a click on a character to its name on the panel (proposal of #461). */
const PANEL_WITHIN_MS = 3000;
/** From Play to the menu gone; the fade out took 0.4 s (#458). */
const LEFT_WITHIN_MS = 5000;
const POLL_MS = 250;
const PLAY_PRESSES = 2;
/** Of an arrow whose page was not seen to turn. */
const NEXT_PRESSES = 2;

export type CharacterPick =
  /** Play was pressed on the right one and the main menu is gone. */
  | { kind: "entering" }
  /** No place shows the kept name. Play was not pressed; the player has to
   *  pick. This is no failed step: trying again would not help. */
  | { kind: "not-found" }
  /** This is not the main menu, or no longer: look at the game anew. */
  | { kind: "no-menu" }
  /** `pick`: no panel came at a place, twice. `play`: Play did nothing, twice. */
  | { kind: "failed"; step: "pick" | "play" };

/** What came of one place. */
type PlaceSeen = "right" | "other" | "no-panel" | "no-menu";

/**
 * Picks the kept character and presses Play. With no name kept there is
 * nothing to compare: its place is taken when a panel appears, and
 * `isInPlayAtPlace` has to say afterwards who is in play.
 *
 * Fails with a `GameError` when the game cannot be looked at, and when the Run
 * is cancelled.
 */
export const pickCharacter = async ({
  game,
  control,
  token,
  character: { name, place },
  onPlay,
}: {
  game: Pick<Game, "look" | "click">;
  control: Pick<GameControl, "compareName">;
  token: CancellationToken;
  character: Pick<KeptCharacter, "name"> & {
    place: NonNullable<KeptCharacter["place"]>;
  };
  /** Hears each press of Play, as it is sent. */
  onPlay?: () => void;
}): Promise<CharacterPick> => {
  const seePanel = () => control.compareName(name, "panel");

  /** Whether the kept one is picked; without its name, whether its slot is. */
  const isRight = async (slot: number): Promise<boolean> => {
    const seen = await seePanel();
    if (name !== null || seen === "none") {
      return seen === "same";
    }
    const menu = await lookAtMainMenu(game);
    return menu !== null && !menu.pickable.has(slot);
  };

  const panelIs = async (
    isThere: boolean,
    withinMs: number
  ): Promise<boolean> => {
    const end = Date.now() + withinMs;
    while (((await seePanel()) !== "none") !== isThere) {
      if (Date.now() >= end) {
        return false;
      }
      await delay(POLL_MS, token);
    }
    return true;
  };

  /**
   * A page further, and whether it was seen to turn: only a page that turns
   * clears the pick (game code), so somebody on it is picked first.
   */
  const turnSeen = async (): Promise<boolean> => {
    const menu = await lookAtMainMenu(game);
    const [slot] = menu?.pickable ?? [];
    if (slot === undefined) {
      return false;
    }
    await clickSlot(game, slot);
    if (!(await panelIs(true, PANEL_WITHIN_MS))) {
      return false;
    }
    for (let press = 1; press <= NEXT_PRESSES; press++) {
      await pageNext(game);
      await delay(PAGE_TURN_MS, token);
      if (await panelIs(false, PAGE_TURN_MS)) {
        return true;
      }
    }
    return false;
  };

  /**
   * To the first page, one press more than it can take, then forward. With no
   * name to compare the page is all that says who it is, so each turn is read
   * back; false when one was not seen.
   */
  const pressTo = async (page: number): Promise<boolean> => {
    for (let i = 0; i <= pageOf(place.count); i++) {
      await pageBack(game);
      await delay(PAGE_TURN_MS, token);
    }
    for (let i = 0; i < page; i++) {
      if (name === null) {
        if (!(await turnSeen())) {
          return false;
        }
      } else {
        await pageNext(game);
        await delay(PAGE_TURN_MS, token);
      }
    }
    return true;
  };

  /**
   * Whether the Frame can be of that page: feet at every place of it but the
   * picked one's, and none past the last. Two full pages look the same.
   */
  const canBePage = async (page: number): Promise<boolean> => {
    const menu = await lookAtMainMenu(game);
    if (menu === null) {
      return true;
    }
    const places = Math.min(
      PLACES_PER_PAGE,
      place.count - page * PLACES_PER_PAGE
    );
    const { pickable } = menu;
    return (
      pickable.size >= places - 1 && [...pickable].every((s) => s < places)
    );
  };

  /** False when it is not that page, also after a second time. */
  const turnTo = async (page: number): Promise<boolean> => {
    if ((await pressTo(page)) && (await canBePage(page))) {
      return true;
    }
    logger.warn(`main menu: this is not page ${page + 1}, turning once more`);
    return (await pressTo(page)) && canBePage(page);
  };

  const tryPlace = async (slot: number): Promise<PlaceSeen> => {
    const before = await lookAtMainMenu(game);
    if (before === null) {
      return "no-menu";
    }
    if (before.pickable.has(slot)) {
      await clickSlot(game, slot);
    }
    const end = Date.now() + PANEL_WITHIN_MS;
    for (;;) {
      if (await isRight(slot)) {
        return "right";
      }
      if (Date.now() >= end) {
        break;
      }
      await delay(POLL_MS, token);
    }
    const after = await lookAtMainMenu(game);
    if (after === null) {
      return "no-menu";
    }
    // Feet still there: the click was lost, and any panel is of the one before.
    return after.pickable.has(slot) || (await seePanel()) === "none"
      ? "no-panel"
      : "other";
  };

  const hasLeft = async (): Promise<boolean> => {
    const end = Date.now() + LEFT_WITHIN_MS;
    for (;;) {
      if ((await lookAtMainMenu(game)) === null) {
        return true;
      }
      if (Date.now() >= end) {
        return false;
      }
      await delay(POLL_MS, token);
    }
  };

  const play = async (slot: number): Promise<CharacterPick> => {
    for (let press = 1; press <= PLAY_PRESSES; press++) {
      // The player may have picked another one meanwhile.
      if (!(await isRight(slot))) {
        if ((await lookAtMainMenu(game)) !== null) {
          return { kind: "not-found" };
        }
        return { kind: press === 1 ? "no-menu" : "entering" };
      }
      logger.log("main menu: the right character is picked, pressing Play");
      onPlay?.();
      await clickPlay(game);
      if (await hasLeft()) {
        return { kind: "entering" };
      }
      logger.warn("main menu: Play did not leave the menu");
    }
    return { kind: "failed", step: "play" };
  };

  if ((await lookAtMainMenu(game)) === null) {
    return { kind: "no-menu" };
  }
  if ((await seePanel()) === "same") {
    return play(slotOf(place.index));
  }

  const others = Array.from({ length: place.count }, (_, i) => i).filter(
    (i) => i !== place.index
  );
  // An arrow that was lost makes the kept place one of another page, and its
  // character another one. So it comes once more at the end.
  const places =
    name === null
      ? [place.index]
      : [
          place.index,
          ...others,
          ...(pageOf(place.count) > 0 ? [place.index] : []),
        ];
  let page: number | null = null;
  let isRetried = false;
  for (const [i, index] of places.entries()) {
    const slot = slotOf(index);
    if (i > others.length) {
      page = null;
    }
    for (;;) {
      if (page !== pageOf(index)) {
        page = pageOf(index);
        if (!(await turnTo(page)) && name === null) {
          return { kind: "failed", step: "pick" };
        }
      }
      const seen = await tryPlace(slot);
      logger.log(`main menu: page ${page + 1}, slot ${slot + 1}: ${seen}`);
      if (seen === "right") {
        return play(slot);
      }
      if (seen === "no-menu") {
        return { kind: "no-menu" };
      }
      if (seen === "other") {
        break;
      }
      if (isRetried) {
        return { kind: "failed", step: "pick" };
      }
      isRetried = true;
      page = null;
    }
  }
  logger.warn(
    "main menu: no character has the name the game froze with; Play is not pressed"
  );
  return { kind: "not-found" };
};
