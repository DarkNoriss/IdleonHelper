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
  pageBack,
  pageNext,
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
/** Clicks sent close together can merge into one (docs/game-input.md; the time is a guess). */
const PAGE_TURN_MS = 500;
const PLAY_PRESSES = 2;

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

  /** To the first page, one press more than it can take, then forward. */
  const turnTo = async (page: number): Promise<void> => {
    for (let i = 0; i <= pageOf(place.count); i++) {
      await pageBack(game);
      await delay(PAGE_TURN_MS, token);
    }
    for (let i = 0; i < page; i++) {
      await pageNext(game);
      await delay(PAGE_TURN_MS, token);
    }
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

  const places =
    name === null
      ? [place.index]
      : [
          place.index,
          ...Array.from({ length: place.count }, (_, i) => i).filter(
            (i) => i !== place.index
          ),
        ];
  let page: number | null = null;
  let isRetried = false;
  for (const index of places) {
    const slot = slotOf(index);
    for (;;) {
      if (page !== pageOf(index)) {
        page = pageOf(index);
        await turnTo(page);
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
