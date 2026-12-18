import type { Point } from "../../../game/game";
import { gameDefaults } from "../../../game/game-defaults";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";
import { closeMenu } from "../../keys";
import {
  BEAN_TRADING_TICKET_COUNT,
  INVENTORY_CENTER,
  STORAGE_CENTER,
} from "./farming-constants";

const SCROLL_DELTA = 120;
const STORAGE_PATH = "ui/codex/quik-ref/storage";
const TICKET = { image: "game-items/crop_transfer_ticket" };
const EMPTY_SLOT = { image: `${STORAGE_PATH}/storage_empty` };

export default defineScript({
  id: "world6.farming.beanTradingGetTickets",
  name: "Bean Trading - Get Tickets",
  run: async ({ token, game }) => {
    // 1. Navigate to storage
    logger.log("bean-trading-get-tickets - navigating to storage");
    await navigation.quickRef.toStorage(game);

    // 2. Ensure small mode is OFF
    const smallModeOn = await game.look({
      image: `${STORAGE_PATH}/storage_small_mode`,
    });
    if (smallModeOn.length > 0) {
      logger.log("bean-trading-get-tickets - turning off small mode");
      await game.click(smallModeOn[0]!.point);
    }

    // 3. Ensure split stack is ON
    const splitStackOff = await game.look({
      image: `${STORAGE_PATH}/storage_split_stack_off`,
    });
    if (splitStackOff.length > 0) {
      logger.log("bean-trading-get-tickets - enabling split stack");
      await game.click(splitStackOff[0]!.point);
    }

    // 4. Scroll storage to first page (scroll up to go back to first tab)
    logger.log("bean-trading-get-tickets - scrolling storage to first page");
    await game.scroll(STORAGE_CENTER, SCROLL_DELTA, {
      times: 30,
      interval: 80,
    });

    // 5. Find the ticket in storage (scroll down page by page, up to 30 times)
    logger.log("bean-trading-get-tickets - looking for crop transfer ticket");
    let ticketVisible = await game.look(TICKET);
    for (let page = 1; ticketVisible.length === 0 && page <= 30; page++) {
      logger.log(
        `bean-trading-get-tickets - ticket not found, scrolling down (${page}/30)`
      );
      await game.scroll(STORAGE_CENTER, -SCROLL_DELTA);
      ticketVisible = await game.waitFor(TICKET, {
        timeoutMs: gameDefaults.waitFor.intervalMs * 4,
      });
    }
    if (ticketVisible.length === 0) {
      logger.log("bean-trading-get-tickets - ticket not found in storage");
      return;
    }

    // 6. Click the ticket (triggers split popup)
    logger.log("bean-trading-get-tickets - clicking ticket");
    await game.clickWhenSeen(TICKET);

    // 7. Find and cache OK button position
    const okResults = await game.waitFor({
      image: `${STORAGE_PATH}/storage_ok`,
    });
    if (okResults.length === 0) {
      logger.log("bean-trading-get-tickets - OK button not found");
      return;
    }
    const okPosition = okResults[0]!.point;
    logger.log(
      `bean-trading-get-tickets - OK button cached at (${okPosition.x}, ${okPosition.y})`
    );

    // 8. Scroll inventory to first page
    logger.log("bean-trading-get-tickets - scrolling inventory to first page");
    await game.scroll(INVENTORY_CENTER, SCROLL_DELTA, {
      times: 10,
      interval: 20,
    });

    // 9. Loop: split and drag tickets to empty inventory slots
    const usedSlots: Point[] = [];
    for (let i = 1; i <= BEAN_TRADING_TICKET_COUNT; i++) {
      // Find empty inventory slots and pick one we haven't used yet
      const emptySlots = (await game.look(EMPTY_SLOT)).map((s) => s.point);
      let targetSlot = emptySlots.find(
        (slot) =>
          !usedSlots.some((used) => used.x === slot.x && used.y === slot.y)
      );

      if (!targetSlot) {
        logger.log(
          "bean-trading-get-tickets - no empty slot, scrolling inventory"
        );
        await game.scroll(INVENTORY_CENTER, -SCROLL_DELTA);
        usedSlots.length = 0;
        targetSlot = (await game.waitFor(EMPTY_SLOT))[0]?.point;
      }

      if (!targetSlot) {
        logger.log(
          "bean-trading-get-tickets - no empty slots available, stopping"
        );
        break;
      }

      usedSlots.push(targetSlot);
      await game.drag(okPosition, targetSlot, { instant: true });
      logger.log(
        `bean-trading-get-tickets - ticket ${i}/${BEAN_TRADING_TICKET_COUNT}`
      );
    }

    // 10. Close storage
    await closeMenu(game, token);
    logger.log("bean-trading-get-tickets - done");
  },
});
