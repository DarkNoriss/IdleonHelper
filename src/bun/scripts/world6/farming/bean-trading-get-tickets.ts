import type { Point } from "../../../game/game";
import { gameDefaults } from "../../../game/game-defaults";
import { logger } from "../../../utils/logger";
import { checkedDrag, type DragOutcome } from "../../_shared/checked-drag";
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
/** Right of the middle between storage and inventory: an empty storage slot looks the same. */
const EMPTY_SLOT = {
  image: `${STORAGE_PATH}/storage_empty`,
  region: {
    x: Math.round((STORAGE_CENTER.x + INVENTORY_CENTER.x) / 2),
    y: 0,
    width: 100_000,
    height: 100_000,
  },
};

/** Two Sightings this close together are the same inventory slot; slots lie much further apart. */
const SAME_SLOT_PX = 10;

const hasSlot = (slots: Point[], slot: Point): boolean =>
  slots.some(
    (s) =>
      Math.abs(s.x - slot.x) <= SAME_SLOT_PX &&
      Math.abs(s.y - slot.y) <= SAME_SLOT_PX
  );

/** What the empty slots say about a ticket dragged to `target`. */
const judgeTicket = (
  before: Point[],
  after: Point[],
  target: Point
): DragOutcome => {
  if (!hasSlot(after, target)) {
    return "landed";
  }
  return before.every((slot) => hasSlot(after, slot)) ? "unchanged" : "other";
};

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

    // 9. Loop: split and drag tickets to empty inventory slots, each checked
    // A slot that took a ticket is no longer empty, so the first empty one is free.
    const lookEmpty = async () =>
      (await game.look(EMPTY_SLOT)).map((s) => s.point);
    for (let i = 1; i <= BEAN_TRADING_TICKET_COUNT; i++) {
      let emptySlots = await lookEmpty();
      if (emptySlots.length === 0) {
        logger.log(
          "bean-trading-get-tickets - no empty slot, scrolling inventory"
        );
        await game.scroll(INVENTORY_CENTER, -SCROLL_DELTA);
        emptySlots = (await game.waitFor(EMPTY_SLOT)).map((s) => s.point);
      }

      const targetSlot = emptySlots[0];
      if (!targetSlot) {
        logger.log(
          "bean-trading-get-tickets - no empty slots available, stopping"
        );
        break;
      }

      const { outcome, sends } = await checkedDrag(game, token, {
        from: okPosition,
        to: targetSlot,
        options: { instant: true },
        read: lookEmpty,
        judge: (after) => judgeTicket(emptySlots, after, targetSlot),
      });
      if (outcome === "unchanged") {
        logger.log(
          `bean-trading-get-tickets - no ticket arrived in ${sends} drags, stopping after ${i - 1}/${BEAN_TRADING_TICKET_COUNT}`
        );
        break;
      }
      // "other": the ticket lies on another slot, which is as good.
      logger.log(
        `bean-trading-get-tickets - ticket ${i}/${BEAN_TRADING_TICKET_COUNT}${sends > 1 ? ` (drag ${sends})` : ""}`
      );
    }

    // 10. Close storage
    await closeMenu(game, token);
    logger.log("bean-trading-get-tickets - done");
  },
});
