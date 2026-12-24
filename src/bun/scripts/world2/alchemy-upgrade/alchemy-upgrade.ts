import type { Selections } from "@/types/alchemy";
import type { Game, Point, Targets } from "../../../game/game";
import { getClickOptionsFromPreset } from "../../../game/game-defaults";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { always, defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";
import { pressKey } from "../../keys";
import {
  ALCHEMY_ARROW_DOWN,
  ALCHEMY_ARROW_UP,
  ALCHEMY_BUBBLE_MATCHER,
  ALCHEMY_CLICKS_PER_BUBBLE,
  ALCHEMY_MAX_SCROLLS,
  ALCHEMY_PAGE_SETTLE_DELAY_MS,
  ALCHEMY_PAGES_PER_COLUMN,
  ALCHEMY_POPUP_DISMISS_DELAY_MS,
  ALCHEMY_UI_MATCHER,
  ALCHEMY_UPGRADE_BUTTON,
  CAULDRON_REGIONS,
  CAULDRON_ORDER,
  type CauldronKey,
  type CauldronUpArrows,
} from "./alchemy-upgrade-constants";

const CLICK_OPTIONS_16X = getClickOptionsFromPreset("16x");

// Reset every cauldron already showing a DOWN arrow to page 1. Columns already
// on page 1 hide their DOWN arrow, so finding only 3 (or 2, or 0) is normal —
// the un-matched columns don't need resetting.
const resetAllColumnsToFirstPage = async (
  game: Game,
  token: CancellationToken
): Promise<void> => {
  const downs = (
    await game.waitFor({
      image: ALCHEMY_ARROW_DOWN,
      matcher: ALCHEMY_UI_MATCHER,
    })
  ).map((s) => s.point);
  const clicksPerColumn = ALCHEMY_PAGES_PER_COLUMN - 1;
  logger.log(
    `alchemy-upgrade - reset - ${downs.length} column(s) not on page 1, clicking down-arrow ${clicksPerColumn}x on each`
  );
  for (const downArrow of downs) {
    await game.click(downArrow, {
      ...CLICK_OPTIONS_16X,
      times: clicksPerColumn,
    });
  }
  if (downs.length > 0) {
    await delay(ALCHEMY_PAGE_SETTLE_DELAY_MS, token);
  }
};

// After reset-to-page-1, all four up-arrows should be visible. Sort by x and
// pair with CAULDRON_ORDER so we can scroll specific cauldrons up between
// search attempts.
const detectUpArrows = async (game: Game): Promise<CauldronUpArrows | null> => {
  const ups = (
    await game.waitFor({ image: ALCHEMY_ARROW_UP, matcher: ALCHEMY_UI_MATCHER })
  ).map((s) => s.point);
  const expected = CAULDRON_ORDER.length;
  if (ups.length !== expected) {
    logger.log(
      `alchemy-upgrade - expected ${expected} up arrows after reset, got ${ups.length} - aborting`
    );
    return null;
  }
  const sorted = [...ups].sort((a, b) => a.x - b.x);
  const result = {} as CauldronUpArrows;
  for (let i = 0; i < CAULDRON_ORDER.length; i++) {
    result[CAULDRON_ORDER[i]!] = sorted[i]!;
  }
  logger.log(
    `alchemy-upgrade - up arrows: ${CAULDRON_ORDER.map((k) => `${k}@(${result[k].x},${result[k].y})`).join(" ")}`
  );
  return result;
};

const scrollColumnUp = async (
  key: CauldronKey,
  upArrows: CauldronUpArrows,
  game: Game
): Promise<void> => {
  await game.click(upArrows[key], CLICK_OPTIONS_16X);
};

const clickBubbleAndBurstUpgrade = async (
  bubblePoint: Point,
  game: Game,
  token: CancellationToken
): Promise<boolean> => {
  await game.click(bubblePoint);

  const upgrade = await game.clickWhenSeen(
    { image: ALCHEMY_UPGRADE_BUTTON, matcher: ALCHEMY_UI_MATCHER },
    { click: { ...CLICK_OPTIONS_16X, times: ALCHEMY_CLICKS_PER_BUBBLE } }
  );
  if (upgrade === null) {
    logger.log("alchemy-upgrade - upgrade button not found after bubble click");
    await pressKey("ESCAPE", game);
    await delay(ALCHEMY_POPUP_DISMISS_DELAY_MS, token);
    return false;
  }

  await pressKey("ESCAPE", game);
  await delay(ALCHEMY_POPUP_DISMISS_DELAY_MS, token);
  return true;
};

// Outstanding tracks the bubbles still to upgrade per cauldron. Once a bubble's
// burst completes, it leaves the Set; once a cauldron's Set is empty, the
// cauldron stops being searched / scrolled.
type Outstanding = Map<CauldronKey, Set<string>>;

const totalRemaining = (outstanding: Outstanding): number => {
  let n = 0;
  for (const set of outstanding.values()) {
    n += set.size;
  }
  return n;
};

// Search one cauldron's selected bubbles, gated by its x-range region so
// matches in neighboring columns can't be misattributed. Each matched bubble is
// clicked + bursted; resolved bubbles are removed from the cauldron's Set.
const searchAndUpgradeCauldron = async (
  cauldron: CauldronKey,
  bubbles: Set<string>,
  game: Game,
  token: CancellationToken
): Promise<void> => {
  if (bubbles.size === 0) {
    return;
  }

  const targets: Targets = {};
  for (const path of bubbles) {
    targets[path] = {
      image: path,
      matcher: ALCHEMY_BUBBLE_MATCHER,
      region: CAULDRON_REGIONS[cauldron],
    };
  }

  const matches = await game.look(targets);

  for (const path of bubbles) {
    const first = matches[path]?.[0]?.point;
    if (!first) {
      continue;
    }
    logger.log(
      `alchemy-upgrade - ${cauldron} matched ${path} at ${first.x},${first.y} - bursting upgrade ${ALCHEMY_CLICKS_PER_BUBBLE}x`
    );
    const upgraded = await clickBubbleAndBurstUpgrade(first, game, token);
    if (upgraded) {
      bubbles.delete(path);
    }
  }
};

const searchAndUpgrade = async (
  outstanding: Outstanding,
  upArrows: CauldronUpArrows,
  game: Game,
  token: CancellationToken
): Promise<void> => {
  for (let attempt = 0; attempt <= ALCHEMY_MAX_SCROLLS; attempt++) {
    logger.log(
      `alchemy-upgrade - attempt ${attempt + 1}/${ALCHEMY_MAX_SCROLLS + 1} - ${totalRemaining(outstanding)} bubble(s) outstanding across ${outstanding.size} column(s)`
    );

    for (const [cauldron, bubbles] of outstanding) {
      await searchAndUpgradeCauldron(cauldron, bubbles, game, token);
    }

    for (const [cauldron, bubbles] of outstanding) {
      if (bubbles.size === 0) {
        outstanding.delete(cauldron);
      }
    }

    if (outstanding.size === 0) {
      logger.log("alchemy-upgrade - all selections resolved");
      return;
    }

    if (attempt < ALCHEMY_MAX_SCROLLS) {
      logger.log(
        `alchemy-upgrade - scrolling up ${outstanding.size} unresolved column(s)`
      );
      for (const key of outstanding.keys()) {
        await scrollColumnUp(key, upArrows, game);
      }
      await delay(ALCHEMY_PAGE_SETTLE_DELAY_MS, token);
    }
  }

  for (const [cauldron, bubbles] of outstanding) {
    for (const path of bubbles) {
      logger.log(
        `alchemy-upgrade - ${cauldron}/${path} not found after ${ALCHEMY_MAX_SCROLLS} scrolls`
      );
    }
  }
};

export default defineScript<[Selections, number]>({
  id: "world2.alchemyUpgrade.run",
  name: "Alchemy - Upgrade Bubbles",
  startsOver: always,
  recurring: {
    intervalFromArgs: ([, intervalMinutes]) => intervalMinutes * 60 * 1000,
  },
  run: async ({ token, game, args: [selections, intervalMinutes] }) => {
    const outstanding: Outstanding = new Map();
    for (const key of CAULDRON_ORDER) {
      const paths = selections[key];
      if (paths && paths.length > 0) {
        outstanding.set(key, new Set(paths));
      }
    }

    if (outstanding.size === 0) {
      logger.log("alchemy-upgrade - no bubbles selected, exiting");
      return;
    }

    const summary = Array.from(outstanding)
      .map(([k, set]) => `${k}:${set.size}`)
      .join(" ");
    logger.log(
      `alchemy-upgrade - starting with ${totalRemaining(outstanding)} bubble(s) across ${outstanding.size} column(s) - ${summary} (every ${intervalMinutes} min)`
    );

    const opened = await navigation.alchemy.toBrewing(game);
    if (!opened) {
      logger.log("alchemy-upgrade - navigation to brewing failed, exiting");
      return;
    }

    await resetAllColumnsToFirstPage(game, token);

    const upArrows = await detectUpArrows(game);
    if (!upArrows) {
      return;
    }

    await searchAndUpgrade(outstanding, upArrows, game, token);

    logger.log("alchemy-upgrade - finished");
  },
});
