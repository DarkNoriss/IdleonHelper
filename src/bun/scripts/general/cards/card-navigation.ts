import type {
  Game,
  Point,
  SightingsOf,
  Target,
  Targets,
} from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { checkedDrag } from "../../_shared/checked-drag";
import {
  CARD_CATEGORIES,
  CARD_CATEGORY_BOTTOM,
  CARD_CATEGORY_TOP,
} from "./card-categories";

/** The list is held this far above the middle of a category's header. */
const GRAB_ABOVE_HEADER = 7;
/** A header this close to where it was aimed at is there. */
const AT_ANCHOR_PX = 8;
/** A header that moved no further than this did not move. */
const STILL_PX = 2;

const categoryTarget = (index: number): Target => ({
  image: CARD_CATEGORIES[index]!.categoryImage,
});

/** Every category, keyed by its index, for one look at the whole list. */
const ALL_CATEGORIES: Record<string, Target> = Object.fromEntries(
  CARD_CATEGORIES.map((_, i) => [String(i), categoryTarget(i)])
);

// The earliest category in list order that is on screen.
const findCurrentCategory = async (game: Game): Promise<number> => {
  const seen = await game.look(ALL_CATEGORIES);
  const index = CARD_CATEGORIES.findIndex(
    (_, i) => (seen[String(i)]?.length ?? 0) > 0
  );
  if (index === -1) {
    throw new Error("No card category visible on screen");
  }
  return index;
};

/**
 * Drags a category's header to the anchor and reads where it went. With
 * `next`, the drag is there to bring that category into view; answers whether
 * it is. At an end of the list the header cannot move, which looks like a
 * lost drag, so a header that stays where it was is logged and no error.
 */
const dragCategory = async (
  index: number,
  anchor: Point,
  game: Game,
  token: CancellationToken,
  next?: number
): Promise<boolean> => {
  const { categoryName } = CARD_CATEGORIES[index]!;
  const found = await game.waitFor(categoryTarget(index));
  if (found.length === 0) {
    throw new Error(`Category ${categoryName} not found on screen`);
  }
  const headerY = found[0]!.point.y;
  const from = { x: 410, y: headerY - GRAB_ABOVE_HEADER };
  logger.log(
    `Dragging ${categoryName} from (${from.x}, ${from.y}) to (${anchor.x}, ${anchor.y})`
  );

  const targets: Targets = {
    header: categoryTarget(index),
    ...(next === undefined ? {} : { next: categoryTarget(next) }),
  };
  const isNextIn = (seen: SightingsOf<Targets>) =>
    next === undefined || (seen.next?.length ?? 0) > 0;
  const { outcome, sends, read } = await checkedDrag(game, token, {
    from,
    to: anchor,
    options: { instant: true },
    read: () => game.look(targets),
    judge: (seen) => {
      const y = seen.header?.[0]?.point.y;
      const isAtAnchor =
        y !== undefined &&
        Math.abs(y - GRAB_ABOVE_HEADER - anchor.y) <= AT_ANCHOR_PX;
      const isStill = y !== undefined && Math.abs(y - headerY) <= STILL_PX;
      // A step has done its work once the list moved and the next one shows.
      const isDone = isAtAnchor || (next !== undefined && !isStill);
      if (isDone && isNextIn(seen)) {
        return "landed";
      }
      return isStill ? "unchanged" : "other";
    },
  });

  if (outcome === "unchanged") {
    logger.log(
      `${categoryName} did not move in ${sends} drags: lost, or the list is at its end`
    );
  } else if (outcome === "other") {
    logger.log(`The drag of ${categoryName} did not end where it should`);
  } else if (sends > 1) {
    logger.log(
      `${categoryName} moved on drag ${sends}; the game lost the ones before`
    );
  }
  return isNextIn(read);
};

export const navigateToCategory = async (
  categoryName: string,
  game: Game,
  token: CancellationToken,
  knownIndex?: number
): Promise<number> => {
  const targetIndex = CARD_CATEGORIES.findIndex(
    (c) => c.categoryName === categoryName
  );
  if (targetIndex === -1) {
    throw new Error(`Unknown card category: ${categoryName}`);
  }

  const currentIndex =
    knownIndex === undefined ? await findCurrentCategory(game) : knownIndex;
  logger.log(
    `Current: ${CARD_CATEGORIES[currentIndex]!.categoryName} (${currentIndex}), target: ${categoryName} (${targetIndex})`
  );

  if (currentIndex === targetIndex) {
    if (knownIndex === undefined) {
      await dragCategory(targetIndex, CARD_CATEGORY_TOP, game, token);
    }
    return targetIndex;
  }

  const scrollDown = targetIndex > currentIndex;
  const step = scrollDown ? 1 : -1;

  // Step through categories one by one toward the target
  for (let i = currentIndex; i !== targetIndex; i += step) {
    token.throwIfCancelled();

    // Drag current category out of the way to reveal the next one
    const nextIndex = i + step;
    const isNextIn = await dragCategory(
      i,
      scrollDown ? CARD_CATEGORY_TOP : CARD_CATEGORY_BOTTOM,
      game,
      token,
      nextIndex
    );
    if (!isNextIn) {
      throw new Error(
        `Failed to find ${CARD_CATEGORIES[nextIndex]!.categoryName} after scrolling`
      );
    }
  }

  // Target is now visible, drag to top
  await dragCategory(targetIndex, CARD_CATEGORY_TOP, game, token);
  return targetIndex;
};
