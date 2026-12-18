import type { Game, Point } from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { delay, logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";
import { closeMenu } from "../../keys";
import {
  BEAN_TRADING_TICKET_COUNT,
  FARMING_GRID,
  INVENTORY_CENTER,
  TICKET_DROP_TARGET,
} from "./farming-constants";

const MAP_PATH = "ui/map";
const WORLD6_PATH = "ui/map/world-6";
const TRADER_PATH = "ui/map/world-6/troll-broodnest";
const TOWN_PATH = "ui/map/world-6/town";
const FARMING_PATH = "ui/map/world-6/town/farming";
const SCROLL_DELTA = 120;
const MAX_INVENTORY_PAGES = 10;

const TICKET = { image: "game-items/crop_transfer_ticket" };

const scrollToFirstPage = async (game: Game): Promise<void> => {
  await game.scroll(INVENTORY_CENTER, SCROLL_DELTA, {
    times: MAX_INVENTORY_PAGES,
    interval: 20,
  });
};

let currentPage = 0;

const resetPageTracking = (): void => {
  currentPage = 0;
};

const findTicket = async (
  game: Game,
  token: CancellationToken
): Promise<Point | null> => {
  for (; currentPage < MAX_INVENTORY_PAGES; currentPage++) {
    const ticket = await game.look(TICKET);
    if (ticket.length > 0) {
      return ticket[0]!.point;
    }

    await game.scroll(INVENTORY_CENTER, -SCROLL_DELTA);
    await delay(200, token);
  }

  return null;
};

const teleportToTrader = async (game: Game): Promise<boolean> => {
  logger.log("bean-trading-trade-crops - teleporting to trader map");
  const mapClicked = await game.clickWhenSeen({ image: MAP_PATH });
  if (mapClicked === null) {
    logger.log("bean-trading-trade-crops - map button not found");
    return false;
  }

  const world6Clicked = await game.clickWhenSeen({
    image: `${MAP_PATH}/world_6`,
  });
  if (world6Clicked === null) {
    logger.log("bean-trading-trade-crops - world 6 tab not found");
    return false;
  }

  const broodnest = await game.clickWhenSeen(
    { image: `${WORLD6_PATH}/troll_broodnest` },
    { click: { times: 2 } }
  );
  if (broodnest === null) {
    logger.log("bean-trading-trade-crops - troll broodnest not found");
    return false;
  }

  return true;
};

const walkToTrader = async (game: Game): Promise<boolean> => {
  logger.log("bean-trading-trade-crops - walking to trader");
  // Seen then clicked 15px below the match, so not a clickWhenSeen.
  const feet = await game.waitFor({ image: `${TRADER_PATH}/legumulyte_feet` });
  if (feet.length === 0) {
    logger.log("bean-trading-trade-crops - legumulyte feet not found");
    return false;
  }

  const { x, y } = feet[0]!.point;
  await game.click({ x, y: y + 15 }, { times: 2 });
  return true;
};

const dropTicket = async (
  token: CancellationToken,
  game: Game
): Promise<boolean> => {
  logger.log("bean-trading-trade-crops - dropping ticket");
  await delay(2000, token);

  const itemsOpened = await navigation.ui.toItems(game);
  if (!itemsOpened) {
    logger.log("bean-trading-trade-crops - failed to open inventory");
    return false;
  }

  const ticket = await findTicket(game, token);
  if (!ticket) {
    logger.log("bean-trading-trade-crops - ticket not found in inventory");
    return false;
  }

  await game.drag(ticket, TICKET_DROP_TARGET, { instant: true });

  await closeMenu(game, token);

  logger.log("bean-trading-trade-crops - waiting for trade dialog");
  const dialog = await game.waitFor({
    image: `${TRADER_PATH}/legumulyte_dialog`,
  });
  if (dialog.length === 0) {
    logger.log("bean-trading-trade-crops - trade dialog did not appear");
    return false;
  }

  return true;
};

const teleportToTown = async (game: Game): Promise<boolean> => {
  logger.log("bean-trading-trade-crops - teleporting to town");
  const mapClicked = await game.clickWhenSeen({ image: MAP_PATH });
  if (mapClicked === null) {
    logger.log("bean-trading-trade-crops - map button not found");
    return false;
  }

  const world6 = await game.clickWhenSeen(
    { image: `${MAP_PATH}/world_6` },
    { click: { times: 2 } }
  );
  if (world6 === null) {
    logger.log("bean-trading-trade-crops - world 6 not found");
    return false;
  }

  return true;
};

const collectCrop = async (
  plotIndex: number,
  game: Game,
  token: CancellationToken
): Promise<boolean> => {
  logger.log(
    `bean-trading-trade-crops - collecting crop plot ${plotIndex + 1}/36`
  );

  const stationClicked = await game.clickWhenSeen({
    image: `${TOWN_PATH}/farming_station`,
  });
  if (stationClicked === null) {
    logger.log("bean-trading-trade-crops - farming station not found");
    return false;
  }

  const compostBag = await game.waitFor({
    image: `${FARMING_PATH}/compost_bag`,
  });
  if (compostBag.length === 0) {
    logger.log("bean-trading-trade-crops - farming station did not open");
    return false;
  }

  await delay(800, token);

  const col = plotIndex % FARMING_GRID.COLUMNS;
  const row = Math.floor(plotIndex / FARMING_GRID.COLUMNS);
  const cropPosition = {
    x: FARMING_GRID.FIRST_POSITION.x + col * FARMING_GRID.X_STEP,
    y: FARMING_GRID.FIRST_POSITION.y + row * FARMING_GRID.Y_STEP,
  };

  await game.click(cropPosition);
  return true;
};

export default defineScript({
  id: "world6.farming.beanTradingTradeCrops",
  name: "Bean Trading - Trade Crops",
  run: async ({ token, game }) => {
    // Verify at least one ticket exists in inventory
    const itemsOpened = await navigation.ui.toItems(game);
    if (!itemsOpened) {
      logger.log("bean-trading-trade-crops - failed to open inventory");
      return;
    }

    await scrollToFirstPage(game);
    resetPageTracking();

    const initialTicket = await findTicket(game, token);
    if (!initialTicket) {
      logger.log("bean-trading-trade-crops - no tickets found in inventory");
      return;
    }

    for (let i = 1; i <= BEAN_TRADING_TICKET_COUNT; i++) {
      token.throwIfCancelled();
      logger.log(
        `bean-trading-trade-crops - iteration ${i}/${BEAN_TRADING_TICKET_COUNT}`
      );

      // Collect crop (iterations 2-37)
      if (i > 1) {
        const townOk = await teleportToTown(game);
        if (!townOk) {
          return;
        }

        const cropOk = await collectCrop(i - 2, game, token);
        if (!cropOk) {
          return;
        }
      }

      // Teleport to trader and trade
      const traderOk = await teleportToTrader(game);
      if (!traderOk) {
        return;
      }

      const walkOk = await walkToTrader(game);
      if (!walkOk) {
        return;
      }

      const dropOk = await dropTicket(token, game);
      if (!dropOk) {
        return;
      }
    }

    logger.log("bean-trading-trade-crops - done");
  },
});
