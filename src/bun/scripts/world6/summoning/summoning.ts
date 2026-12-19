import type { Game, Point, Target } from "../../../game/game";
import { getClickOptionsFromPreset } from "../../../game/game-defaults";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { delay, logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import {
  BEGIN_MATCH,
  BOARD,
  CHEST,
  CHEST_CLICK_DELAY_MS,
  CHEST_COLLECTION_TIMEOUT_MS,
  CLICK_BATCH_SIZE,
  CLICK_SPEED_PRESET,
  CLICK_X,
  INFINITY_ICON,
  INIT_CONFIRM_TIMEOUT_MS,
  MIN_Y_SPACING,
  POST_CHEST_DELAY_MS,
  SUMMONING_ICON,
  UI_MATCHER,
} from "./summoning-constants";
import { jitteredYs } from "./summoning-helpers";

const ui = (image: string): Target => ({ image, matcher: UI_MATCHER });
const infinityIcon = ui(INFINITY_ICON);
const beginMatchButton = ui(BEGIN_MATCH);
const chestIcon = ui(CHEST);
const summoningIcon = ui(SUMMONING_ICON);

const ensureBeginMatchScreen = async (game: Game): Promise<void> => {
  const visibility = await game.look({
    infinity: infinityIcon,
    beginMatch: beginMatchButton,
  });

  const infinityMatches = visibility.infinity;
  const beginMatchMatches = visibility.beginMatch;

  if (beginMatchMatches.length > 0) {
    logger.log("summoning - init: begin_match visible, proceeding");
    return;
  }

  if (infinityMatches.length === 0) {
    throw new Error(
      "summoning - init: neither infinity nor begin_match visible - not on summoning screen"
    );
  }

  logger.log(
    "summoning - init: infinity visible, double-clicking to enter endless"
  );
  await game.click(infinityMatches[0]!.point, { times: 2 });

  const confirm = await game.waitFor(beginMatchButton, {
    timeoutMs: INIT_CONFIRM_TIMEOUT_MS,
  });
  if (confirm.length === 0) {
    throw new Error(
      "summoning - init: begin_match did not appear after double-click infinity"
    );
  }
  logger.log("summoning - init: begin_match confirmed after endless select");
};

type BoardYRange = { yMin: number; yMax: number };

const detectBoardYRange = async (game: Game): Promise<BoardYRange> => {
  const matches = (await game.look({ image: BOARD })).map((s) => s.point);
  if (matches.length === 0) {
    throw new Error(
      "summoning - board: board.png not visible - not on summoning board"
    );
  }
  let yMin = matches[0]!.y;
  let yMax = matches[0]!.y;
  for (const m of matches) {
    if (m.y < yMin) {
      yMin = m.y;
    }
    if (m.y > yMax) {
      yMax = m.y;
    }
  }
  logger.log(
    `summoning - board: y=[${yMin},${yMax}] matches=${matches.length}`
  );
  return { yMin, yMax };
};

const startMatch = async (game: Game): Promise<void> => {
  const beginMatch = await game.clickWhenSeen(beginMatchButton);
  if (beginMatch === null) {
    throw new Error("summoning - start: begin_match button not found");
  }
  logger.log("summoning - start: clicked begin_match");
};

const clickUntilChestVisible = async (
  range: BoardYRange,
  game: Game,
  token: CancellationToken
): Promise<Point> => {
  const clickOptions = getClickOptionsFromPreset(CLICK_SPEED_PRESET);
  let iteration = 0;
  while (true) {
    token.throwIfCancelled();
    iteration++;
    const ys = jitteredYs(
      range.yMin,
      range.yMax,
      CLICK_BATCH_SIZE,
      MIN_Y_SPACING
    );
    const points: Point[] = ys.map((y) => ({ x: CLICK_X, y }));
    await game.clickAll(points, clickOptions);
    const chest = await game.look(chestIcon);
    if (chest.length > 0) {
      const { point } = chest[0]!;
      logger.log(
        `summoning - click: chest visible after batch ${iteration} at ${point.x},${point.y}`
      );
      return point;
    }
    logger.log(
      `summoning - click: batch ${iteration} complete - chest not visible`
    );
  }
};

const reopenSummoningUi = async (
  summoningIconPoint: Point,
  game: Game
): Promise<void> => {
  logger.log(
    `summoning - chest: summoning icon visible at ${summoningIconPoint.x},${summoningIconPoint.y} - UI was closed, reopening`
  );
  await game.click(summoningIconPoint);
  const confirm = await game.waitFor(infinityIcon, {
    timeoutMs: INIT_CONFIRM_TIMEOUT_MS,
  });
  if (confirm.length === 0) {
    throw new Error(
      "summoning - chest: clicked summoning icon but infinity did not reappear"
    );
  }
  logger.log("summoning - chest: infinity confirmed after reopen");
};

const collectChest = async (
  chestPoint: Point,
  game: Game,
  token: CancellationToken
): Promise<void> => {
  logger.log(
    `summoning - chest: clicking fixed point ${chestPoint.x},${chestPoint.y} until menu returns`
  );
  const start = Date.now();
  while (true) {
    token.throwIfCancelled();
    if (Date.now() - start > CHEST_COLLECTION_TIMEOUT_MS) {
      throw new Error(
        `summoning - chest: collection timed out after ${CHEST_COLLECTION_TIMEOUT_MS}ms`
      );
    }
    const visibility = await game.look({
      infinity: infinityIcon,
      summoning: summoningIcon,
    });
    const infinity = visibility.infinity;
    const summoning = visibility.summoning;

    if (infinity.length > 0) {
      logger.log("summoning - chest: infinity visible - back at menu");
      return;
    }

    if (summoning.length > 0) {
      await reopenSummoningUi(summoning[0]!.point, game);
      return;
    }

    await game.click(chestPoint);
    await delay(CHEST_CLICK_DELAY_MS, token);
  }
};

export const summoningStartEndless = defineScript({
  id: "world6.summoning.startEndlessAutobattler",
  name: "Endless Autobattler",
  run: async ({ token, game }) => {
    logger.log("summoning - starting endless autobattler loop");
    let round = 0;
    while (!token.isCancelled()) {
      token.throwIfCancelled();
      round++;
      logger.log(`summoning - round ${round}: init`);

      await ensureBeginMatchScreen(game);
      const range = await detectBoardYRange(game);
      await startMatch(game);
      const chestPoint = await clickUntilChestVisible(range, game, token);
      await collectChest(chestPoint, game, token);
      await delay(POST_CHEST_DELAY_MS, token);

      logger.log(`summoning - round ${round}: complete`);
    }
  },
});

export const summoningStartAutobattler = defineScript({
  id: "world6.summoning.startAutobattler",
  name: "Autobattler",
  run: async ({ token, game }) => {
    logger.log("summoning - autobattler: starting single-match run");

    // Seen first, clicked only after the board is read, so not clickWhenSeen.
    const beginMatch = await game.waitFor(beginMatchButton);
    if (beginMatch.length === 0) {
      throw new Error(
        "summoning - autobattler: begin_match not visible - open the pre-battle screen first"
      );
    }

    const range = await detectBoardYRange(game);

    logger.log("summoning - autobattler: clicking begin_match");
    await game.click(beginMatch[0]!.point);

    const chest = await clickUntilChestVisible(range, game, token);
    logger.log(
      `summoning - autobattler: chest visible at ${chest.x},${chest.y} - leaving collection to user`
    );
  },
});
