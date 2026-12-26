// A character's post, changed by hand in the game (#701): pick the Sigil, the
// cauldron or the liquid, then click the character in the list.
//
// Both clicks are switches. A second one on what is picked drops it, and one on
// a character that is already there takes it off. So a click goes out only on a
// screen that reads otherwise, and what is picked is read again with the list.

import { postName } from "../../../../shared/alchemy/post-words";
import type { AlchemyPost } from "../../../../types/alchemy";
import type { Point } from "../../../game/game";
import { type ReachState, reachState } from "../../_shared/reach-state";
import { type AlchemyTab, readAlchemy } from "./alchemy-screen";
import {
  CHARACTERS_ON_PAGE,
  type CharacterList,
  readCharacterList,
} from "./character-list";
import {
  CAULDRON_PANELS,
  LIQUID_PANELS,
  readCauldronPanel,
  readLiquidPanel,
} from "./panels";
import {
  readOpenSigil,
  SIGIL_PANEL,
  sigilPanel,
  sigilPoint,
} from "./pay-to-win-screen";
import {
  CannotTell,
  openTab,
  type ScreenDeps,
  SHORT_CLICK,
  steady,
  Unread,
} from "./way-in";

export type Station = Exclude<AlchemyPost, "none">;

/** Beside the panel that each opens, where BREW and DECANT stand. */
export const CAULDRON_POINTS: readonly Point[] = [125, 395, 580, 735].map(
  (x) => ({ x, y: 440 })
);
export const LIQUID_POINTS: readonly Point[] = [120, 280, 490, 680].map(
  (x) => ({ x, y: 440 })
);
const POUR_PANEL = { width: 341, height: 212 } as const;

/** In the middle of a character's row, and what turns the list. */
export const characterPoint = (character: number): Point => ({
  x: 872,
  y: 80 + 69 * (character % CHARACTERS_ON_PAGE),
});
export const LIST_ARROWS = {
  back: { x: 812, y: 475 },
  on: { x: 933, y: 475 },
} as const;

export const pageOfCharacter = (character: number): number =>
  Math.floor(character / CHARACTERS_ON_PAGE) + 1;

/** One word for each post, to compare them by. */
export const postKey = (post: AlchemyPost): string => {
  if (post === "none") {
    return post;
  }
  switch (post.at) {
    case "cauldron":
      return `cauldron ${post.cauldron}`;
    case "liquid":
      return `liquid ${post.liquid}`;
    case "sigil":
      return `sigil ${post.sigil}`;
    default:
      return post satisfies never;
  }
};

const TABS = {
  cauldron: "brewing",
  liquid: "liquid",
  sigil: "payToWin",
} as const satisfies Record<Station["at"], AlchemyTab>;

export const tabOfStation = ({ at }: Station): AlchemyTab => TABS[at];

const pointOf = (station: Station): Point => {
  switch (station.at) {
    case "cauldron":
      return CAULDRON_POINTS[station.cauldron]!;
    case "liquid":
      return LIQUID_POINTS[station.liquid]!;
    case "sigil":
      return sigilPoint(station.sigil);
    default:
      return station satisfies never;
  }
};

const panelOf = (
  station: Station
): { corner: Point; size: { width: number; height: number } } => {
  switch (station.at) {
    case "cauldron":
      return { corner: CAULDRON_PANELS[station.cauldron]!, size: POUR_PANEL };
    case "liquid":
      return { corner: LIQUID_PANELS[station.liquid]!, size: POUR_PANEL };
    case "sigil":
      return { corner: sigilPanel(station.sigil), size: SIGIL_PANEL };
    default:
      return station satisfies never;
  }
};

/** Whether the panel takes, or may take, a click there: on a place with a
 *  character in it that takes the character off. */
const covers = (open: Station, { x, y }: Point): boolean => {
  const { corner, size } = panelOf(open);
  const margin = 10;
  return (
    x >= corner.x - margin &&
    x < corner.x + size.width + margin &&
    y >= corner.y - margin &&
    y < corner.y + size.height + margin
  );
};

/** What is picked on the tab of this kind; null when it cannot be told. */
const readPicked = async (
  { game }: Pick<ScreenDeps, "game">,
  at: Station["at"]
): Promise<Station | "none" | null> => {
  if (at === "sigil") {
    const sigil = await readOpenSigil(game);
    return sigil === null
      ? null
      : typeof sigil === "number"
        ? { at, sigil }
        : "none";
  }
  const open =
    at === "cauldron"
      ? await readCauldronPanel(game)
      : await readLiquidPanel(game);
  if (open !== null) {
    return "cauldron" in open
      ? { at: "cauldron", cauldron: open.cauldron }
      : { at: "liquid", liquid: open.liquid };
  }
  const { tab, hasPanel } = await readAlchemy(game);
  return tab === TABS[at] && !hasPanel ? "none" : null;
};

const press = async (
  deps: ScreenDeps,
  step: string,
  wanted: string,
  state: Pick<ReachState<string>, "read" | "click">
): Promise<void> => {
  const {
    answer,
    clicks,
    state: last,
  } = await reachState(deps, {
    ...state,
    isThere: (one) => one === wanted,
    options: SHORT_CLICK,
  });
  if (answer !== "there") {
    throw new CannotTell(
      `${step}: ${
        answer === "unchanged"
          ? `nothing changed after ${clicks} clicks`
          : `the screen reads ${last ?? "nothing known"}`
      }`
    );
  }
};

/** Opens the tab of a Sigil, a cauldron or a liquid and picks it. */
export const pickStation = async (
  deps: ScreenDeps,
  station: Station
): Promise<void> => {
  await openTab(deps, tabOfStation(station));
  const click = pointOf(station);
  const read = async () => {
    const picked = await readPicked(deps, station.at);
    return picked && postKey(picked);
  };
  const open = await steady(
    deps,
    async () =>
      (await readPicked(deps, station.at)) ?? new Unread("what is picked")
  );
  if (
    open !== "none" &&
    postKey(open) !== postKey(station) &&
    covers(open, click)
  ) {
    await press(deps, `close ${postName(open)}`, "none", {
      read,
      click: pointOf(open),
    });
  }
  await press(deps, `pick ${postName(station)}`, postKey(station), {
    read,
    click,
  });
};

/** One page of the list, as two looks in a row agree. A row may be null. */
export const readPage = (
  deps: ScreenDeps,
  isDone: (list: CharacterList) => boolean = ({ rows }) => !rows.includes(null)
): Promise<CharacterList & { page: number }> =>
  steady(
    deps,
    async () => {
      const list = await readCharacterList(deps.game);
      return list.page === null
        ? new Unread("the list of characters")
        : { ...list, page: list.page };
    },
    isDone
  );

/** Turns the list to a page and reads it. */
export const turnList = async (
  deps: ScreenDeps,
  wanted: number
): Promise<CharacterList> => {
  let { page } = await readPage(deps);
  while (page !== wanted) {
    const next = page < wanted ? page + 1 : page - 1;
    await press(deps, `turn to page ${next} of the characters`, `${next}`, {
      read: async () => {
        const list = await readCharacterList(deps.game);
        return list.page === null ? null : `${list.page}`;
      },
      click: LIST_ARROWS[next > page ? "on" : "back"],
    });
    page = next;
  }
  return readPage(deps);
};

/**
 * Sends a character to what is picked, and gives the post that its row names
 * then. A late click may have taken it off again: then that is "none".
 */
export const sendCharacter = async (
  deps: ScreenDeps,
  character: number,
  station: Station
): Promise<AlchemyPost> => {
  const page = pageOfCharacter(character);
  const step = `send character ${character + 1} to ${postName(station)}`;
  await turnList(deps, page);
  let post: AlchemyPost | null = null;
  const { answer, clicks } = await reachState(deps, {
    // Never on another page, nor with another thing picked.
    read: async () => {
      const picked = await readPicked(deps, station.at);
      if (picked === null || postKey(picked) !== postKey(station)) {
        return null;
      }
      const list = await readCharacterList(deps.game);
      const row = list.rows[character % CHARACTERS_ON_PAGE] ?? null;
      if (list.page !== page || row === null || row === "empty") {
        return null;
      }
      post = row;
      return postKey(row);
    },
    isThere: (at) => at === postKey(station),
    click: characterPoint(character),
    options: SHORT_CLICK,
  });
  if (answer === "unchanged") {
    throw new CannotTell(
      `${step}: its row stays the same after ${clicks} clicks, all places there may be taken`
    );
  }
  if (post === null) {
    throw new CannotTell(`${step}: its row does not read`);
  }
  if (answer === "unknown" && clicks === 0) {
    throw new CannotTell(`${step}: what is picked does not read`);
  }
  return post;
};
