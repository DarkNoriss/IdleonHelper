import type { Game, Point, Target } from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import {
  CARD_CATEGORIES,
  CARD_CATEGORY_BOTTOM,
  CARD_CATEGORY_TOP,
} from "./card-categories";

const MAX_SCROLL_ATTEMPTS = 20;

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

// Find a category's position and drag it to the anchor point
const dragCategory = async (
  index: number,
  anchor: Point,
  game: Game
): Promise<void> => {
  const category = CARD_CATEGORIES[index]!;
  const found = await game.waitFor(categoryTarget(index));
  if (found.length === 0) {
    throw new Error(`Category ${category.categoryName} not found on screen`);
  }
  const point = { x: 410, y: found[0]!.point.y - 7 };
  logger.log(
    `Dragging ${category.categoryName} from (${point.x}, ${point.y}) to anchor`
  );
  await game.drag(point, anchor, { instant: true });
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
      await dragCategory(targetIndex, CARD_CATEGORY_TOP, game);
    }
    return targetIndex;
  }

  const scrollDown = targetIndex > currentIndex;
  const step = scrollDown ? 1 : -1;

  // Step through categories one by one toward the target
  for (let i = currentIndex; i !== targetIndex; i += step) {
    token.throwIfCancelled();

    // Drag current category out of the way to reveal the next one
    await dragCategory(
      i,
      scrollDown ? CARD_CATEGORY_TOP : CARD_CATEGORY_BOTTOM,
      game
    );

    // Wait for next category to appear
    const nextIndex = i + step;
    const nextCategory = CARD_CATEGORIES[nextIndex]!;
    let found = false;

    for (let attempt = 0; attempt < MAX_SCROLL_ATTEMPTS; attempt++) {
      const visible = await game.look(categoryTarget(nextIndex));
      if (visible.length > 0) {
        found = true;
        break;
      }
    }

    if (!found) {
      throw new Error(
        `Failed to find ${nextCategory.categoryName} after scrolling`
      );
    }
  }

  // Target is now visible, drag to top
  await dragCategory(targetIndex, CARD_CATEGORY_TOP, game);
  return targetIndex;
};
