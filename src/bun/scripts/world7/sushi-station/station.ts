// Getting the Sushi Station ready for a mode (#209, #220): open it from
// wherever the character is, MOVE mode off, Tier Vision on.

import type {
  Game,
  Point,
  ReadSlotsRequest,
  Sighting,
  SightingsOf,
  SlotRead,
  SlotsRead,
  Target,
} from "../../../game/game";
import type { CleanupGame } from "../../../game/game-run";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { UPGRADER_UI_MATCHER } from "../../_shared/upgrader/index";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closeMenu, Key } from "../../keys";
import { TIER_LABEL } from "./board-reader";
import {
  SUSHI_CLICK_OPTIONS,
  SUSHI_PATH,
  SUSHI_TAB,
  SUSHI_TIERS_OFF,
  SUSHI_TIERS_ON,
  SUSHI_UPGRADE_TAB,
} from "./sushi-station-constants";

export type StationLog = (
  level: "info" | "warn" | "error",
  msg: string
) => void;

/**
 * The station is open when either tab label is seen. Which tab is active is
 * read from the icons (`TAB_REQUEST`): the labels look alike either way.
 */
export const STATION_TABS = {
  sushiTab: { image: SUSHI_TAB, matcher: UPGRADER_UI_MATCHER },
  upgradeTab: { image: SUSHI_UPGRADE_TAB, matcher: UPGRADER_UI_MATCHER },
} as const;

export type StationTab = "sushi" | "upgrade" | "bonus";
const TAB_ORDER: readonly StationTab[] = ["sushi", "upgrade", "bonus"];

/** Each tab's label, where a click opens it (#209). */
export const TAB_POINTS: Readonly<Record<StationTab, Point>> = {
  sushi: { x: 787, y: 70 },
  upgrade: { x: 857, y: 70 },
  bonus: { x: 925, y: 70 },
};

/**
 * One readSlots over the three tab icons (#244). The game draws the active
 * tab's icon at alpha 1 and the others at 0.7 (N.js), so only the active
 * icon has its black outline: pixels under V 40 in its region. The tab
 * labels look alike in both states, so their Targets tell only that the
 * station is open.
 */
export const TAB_REQUEST: ReadSlotsRequest = {
  positions: [
    { x: 789, y: 50 },
    { x: 862, y: 50 },
    { x: 930, y: 50 },
  ],
  label: TIER_LABEL,
  sample: { x: 0, y: 0 },
  region: { width: 50, height: 20, brightV: 40 },
};
const TAB_REGION_PIXELS = 50 * 20;
/** Dark pixels that make an icon the active one; live 52-83 active (hovered or not), 0 inactive. */
export const ACTIVE_TAB_DARK_PIXELS = 25;
/** How long the read after a tab click waits for its icon to turn active. */
export const TAB_SETTLE_MS = 1500;
/**
 * How much longer a tab click not seen in `TAB_SETTLE_MS` is waited for: a
 * game slowed by CPU load opened the UPGRADE tab after Auto had given up on
 * it, and Auto played a Cycle on that tab (#314).
 */
export const TAB_LATE_MS = 2000;
/** Tries to get the SUSHI tab back before the Cycle stops. */
export const SUSHI_TAB_LOOKS = 4;
/** Between two tries for the SUSHI tab. */
export const TAB_POLL_MS = 250;

/** The active tab from a tab read: the icon with the most dark pixels; null when none has enough. */
export const activeTabOf = (read: SlotsRead): StationTab | null => {
  let active: StationTab | null = null;
  let most = ACTIVE_TAB_DARK_PIXELS - 1;
  read.slots.forEach((slot, i) => {
    const dark = TAB_REGION_PIXELS - slot.bright;
    if (dark > most) {
      most = dark;
      active = TAB_ORDER[i] ?? null;
    }
  });
  return active;
};

/** The tab the open station shows now: one read of the tab icons. */
export const activeTab = async (game: Game): Promise<StationTab | null> =>
  activeTabOf(await game.readSlots(TAB_REQUEST));

/**
 * Opens `tab` on the open station: nothing when it is already active, else
 * a click on its label and a wait for its icon to turn active, waited for
 * `TAB_LATE_MS` more when it does not turn in `TAB_SETTLE_MS` (#314).
 */
export const switchTab = async (
  game: Game,
  tab: StationTab
): Promise<boolean> => {
  const first = await game.readSlots(TAB_REQUEST);
  if (activeTabOf(first) === tab) {
    return true;
  }
  await game.click(TAB_POINTS[tab]);
  const waitFrom = (previous: SlotsRead, timeoutMs: number) =>
    game.readSlots({
      ...TAB_REQUEST,
      until: {
        previous: previous.slots,
        watch: [TAB_ORDER.indexOf(tab)],
        timeoutMs,
        compare: "pixels",
      },
    });
  const after = await waitFrom(first, TAB_SETTLE_MS);
  if (activeTabOf(after) === tab) {
    return true;
  }
  return activeTabOf(await waitFrom(after, TAB_LATE_MS)) === tab;
};

/**
 * Gets the SUSHI tab back, confirmed by its icon: up to `SUSHI_TAB_LOOKS`
 * tries. False when it did not come back: the Cycle stops rather than act
 * on a screen that is not the Board (#314).
 */
export const returnToSushi = async (
  game: Game,
  token: CancellationToken,
  pause: (ms: number) => Promise<void> = (ms) => Bun.sleep(ms)
): Promise<boolean> => {
  for (let i = 0; i < SUSHI_TAB_LOOKS; i++) {
    token.throwIfCancelled();
    if (await switchTab(game, "sushi")) {
      return true;
    }
    if (i < SUSHI_TAB_LOOKS - 1) {
      await pause(TAB_POLL_MS);
    }
  }
  return false;
};

/**
 * The "Sushi Station" label the World 7 town draws over the paper stack
 * (#209, #294); a click on it opens the station. Only its white text is
 * matched (pixels of S <= 30 and V >= 200): the sea and cliffs behind it
 * change as the camera pans, and they broke the colour templates of the
 * stack and its option. With the character on the stack the game draws a
 * chat bubble there instead, and the label is not shown.
 */
export const STATION_LABEL: Target = {
  image: `${SUSHI_PATH}/sushi_station_label`,
  matcher: {
    kind: "hsv",
    lower: { h: 0, s: 0, v: 200 },
    upper: { h: 180, s: 30, v: 255 },
  },
};
/**
 * The paper stack under the label (#244 pass 4). The game hides the label
 * (a chat bubble shows over the stack instead) until the stack is clicked,
 * then shows it again with Mr. Minehead's: live, after the station closed,
 * it was hidden whether the character stood on the stack or by it, and the
 * walk never found it. Only the paper's white is matched (S <= 40, V >=
 * 170), from its lower left: the bubble sits on its upper right, and the
 * character hides it when standing on it (0.31-0.37 there, 0.94-1.0 in view).
 */
export const PAPER_STACK: Target = {
  image: `${SUSHI_PATH}/paper_stack`,
  matcher: {
    kind: "hsv",
    lower: { h: 0, s: 0, v: 170 },
    upper: { h: 180, s: 40, v: 255 },
  },
  threshold: 0.9,
};
/** What the town shows of the way into the station: its label, or the stack. */
export const TOWN_STATION = {
  label: STATION_LABEL,
  stack: PAPER_STACK,
} as const;
/** How long the look after a click on the paper stack waits for the label. */
export const STACK_LABEL_WAIT_MS = 2000;
/**
 * The paper stack's x at or left of which its label is in full view (#244
 * pass 4): the label sits about 150 px right of the stack, and live it was
 * whole with the stack at x 622-705 and hidden or cut by the window's right
 * edge with the stack at 752-916.
 */
export const STACK_NEAR_X = 700;
/** One tap right toward a paper stack seen right of `STACK_NEAR_X`. */
export const STACK_TAP_MS = 150;
/** How long after a tap the stack is looked for: the camera pans after the walk. */
export const STACK_TAP_SETTLE_MS = 600;
/** Taps toward the stack at most: live, 4 of 150 ms took it from x 916 to 705. */
export const STACK_TAPS = 8;
export const MAP_BUTTON: Target = { image: "ui/map" };
/**
 * The game menu's CHANGE SERVER button (#244 pass 7). Escape with no panel
 * open opens this menu, and the menu takes the arrow keys.
 */
export const GAME_MENU: Target = { image: "ui/menu/change_server" };
/** On the world map (#209): the WORLD 7 tab, double-clicked, then TELEPORT. */
export const WORLD_7_TAB: Point = { x: 38, y: 86 };
export const TELEPORT_BUTTON: Point = { x: 316, y: 464 };

export const TIER_VISION = {
  tiersOn: { image: SUSHI_TIERS_ON },
  tiersOff: { image: SUSHI_TIERS_OFF },
} as const;

/** The MOVE glove and the pixel that tells on from off (#209). */
export const GLOVE: Point = { x: 780, y: 140 };
const GLOVE_PIXEL: Point = { x: 770, y: 135 };

/** One readSlots on the glove pixel: its HSV is all that is used. */
export const GLOVE_REQUEST: ReadSlotsRequest = {
  positions: [GLOVE_PIXEL],
  label: TIER_LABEL,
  sample: { x: 0, y: 0 },
  region: { width: 1, height: 1, brightV: 255 },
};

export const OPEN_ATTEMPTS = 3;

/**
 * How long Left is held to walk the character off the paper stack (#244
 * pass 6). An open leaves it by the stack, where it can hide the label once
 * the station closes; 700 ms walked it clear onto the desk platform.
 */
export const STEP_OFF_MS = 700;
/** How long the look after a step waits for the label: the camera pans after the walk. */
export const STEP_OFF_WAIT_MS = 2000;
/**
 * The step right after a step left that did not show the label (#294): back
 * past where the character stood. Far left of the stack, the label is cut
 * by the window's right edge, and the step left only cut more of it.
 */
export const STEP_BACK_MS = 2 * STEP_OFF_MS;

/**
 * The walk that looks for the label on either side (#294): left, then right
 * past the start. The stack stands at the right end of its platform, so the
 * walk goes no further right. Each step ends with a look; when none shows
 * the label, the character walks back to the start, so a failed open does
 * not move it and every retry walks the same bounded path.
 */
const LABEL_WALK: readonly { key: number; holdTime: number; why: string }[] = [
  {
    key: Key.LEFT,
    holdTime: STEP_OFF_MS,
    why: "step left — the Sushi Station label is not in view; the character may stand on the paper stack",
  },
  {
    key: Key.RIGHT,
    holdTime: STEP_BACK_MS,
    why: "step right — the step left did not show the Sushi Station label; the character may stand far left of the paper stack",
  },
];
/** Left from the walk's end back to its start: -700 + 1400 ms. */
const WALK_HOME_MS = STEP_BACK_MS - STEP_OFF_MS;

export type MoveMode = "on" | "off" | "absent";

/**
 * MOVE from the glove pixel: on `(255,137,130)` pale pink, off `(239,74,67)`
 * saturated red (#209); anything else, no glove (Movement Mittens not owned).
 * HSV in OpenCV's scale: on S ~125, off S ~183.
 */
export const moveModeOf = (read: SlotRead): MoveMode => {
  const { h, s, v } = read.hsv;
  const red = h <= 10 || h >= 170;
  if (!red || v < 200 || s < 90) {
    return "absent";
  }
  return s >= 155 ? "off" : "on";
};

/** MOVE mode as the glove pixel shows it now. */
export const readMove = async (game: CleanupGame): Promise<MoveMode> => {
  const read = await game.readSlots(GLOVE_REQUEST);
  return moveModeOf(read.slots[0]!);
};

/**
 * How long the read after a glove click waits for the glove to change. Live
 * (#244) the read right after the click still showed the old state, and the
 * glove changed within ~300 ms.
 */
export const GLOVE_SETTLE_MS = 1500;

/**
 * MOVE mode after a click on the glove: read at once, and when that does not
 * show `want` yet, wait up to `GLOVE_SETTLE_MS` for the glove pixel to change.
 */
export const readMoveAfterClick = async (
  game: CleanupGame,
  want: Exclude<MoveMode, "absent">
): Promise<MoveMode> => {
  const first = await game.readSlots(GLOVE_REQUEST);
  const now = moveModeOf(first.slots[0]!);
  if (now === want) {
    return now;
  }
  const later = await game.readSlots({
    ...GLOVE_REQUEST,
    until: {
      previous: first.slots,
      watch: [0],
      timeoutMs: GLOVE_SETTLE_MS,
    },
  });
  return moveModeOf(later.slots[0]!);
};

/**
 * Opens the station on its SUSHI tab, the message from Lava closed first
 * (#393: it sits over the label): already open; else a click on the
 * Sushi Station label if the World 7 town shows it (after Escape closes open
 * panels, and a walk to either side); else MAP, WORLD 7, TELEPORT and the
 * label. Gives up after `OPEN_ATTEMPTS`.
 */
export const openStation = async (
  game: Game,
  token: CancellationToken,
  log: StationLog
): Promise<boolean> => {
  const tabs = async (): Promise<boolean> => {
    const seen = await game.look(STATION_TABS);
    if (seen.sushiTab.length === 0 && seen.upgradeTab.length === 0) {
      return false;
    }
    return switchTab(game, "sushi");
  };

  /** Escape closes an open panel; with none open it opens the game menu, closed again here. */
  const closePanels = async (): Promise<void> => {
    await closeMenu(game, token);
    if ((await game.look(GAME_MENU)).length > 0) {
      log(
        "info",
        "close the game menu — the Escape opened it: no panel was open"
      );
      await closeMenu(game, token);
    }
  };

  /**
   * The label if the town shows it; else, with the paper stack in view, a
   * click on the stack and the label it brings back (#244 pass 4).
   */
  const labelOf = async (
    first: SightingsOf<typeof TOWN_STATION>
  ): Promise<Sighting[]> => {
    let seen = first;
    // Far left of the stack the label is hidden or cut by the window's
    // right edge: tap right until the stack is near (#244 pass 4).
    for (
      let tap = 0;
      tap < STACK_TAPS &&
      seen.label.length === 0 &&
      (seen.stack[0]?.point.x ?? 0) > STACK_NEAR_X;
      tap++
    ) {
      if (tap === 0) {
        log(
          "info",
          `walk right — the paper stack is at x ${seen.stack[0]!.point.x}, too far right for its label to be in view`
        );
      }
      await game.key(Key.RIGHT, { holdTime: STACK_TAP_MS });
      await delay(STACK_TAP_SETTLE_MS, token);
      seen = await game.look(TOWN_STATION);
    }
    const stack = seen.stack[0];
    if (seen.label.length > 0 || stack === undefined) {
      return seen.label;
    }
    log(
      "info",
      "click the paper stack — the Sushi Station label is hidden; a click on the stack shows it"
    );
    await game.click(stack.point);
    return game.waitFor(STATION_LABEL, { timeoutMs: STACK_LABEL_WAIT_MS });
  };

  const reasons: string[] = [];
  for (let attempt = 1; attempt <= OPEN_ATTEMPTS; attempt++) {
    await closeLavaMessage(game, token, log);
    if (await tabs()) {
      return true;
    }
    let label = await game.look(STATION_LABEL);
    if (label.length === 0) {
      await closePanels();
      // A world map left open hid the message's X until now (#393).
      await closeLavaMessage(game, token, log);
      label = await labelOf(await game.look(TOWN_STATION));
    }
    // TELEPORT within the town does not move a character that hides the
    // label, so the first attempt walks it off first, to either side (#294).
    if (label.length === 0 && attempt === 1) {
      for (const step of LABEL_WALK) {
        log("info", step.why);
        await game.key(step.key, { holdTime: step.holdTime });
        label = await labelOf(
          await game.waitFor(TOWN_STATION, { timeoutMs: STEP_OFF_WAIT_MS })
        );
        if (label.length > 0) {
          break;
        }
      }
      if (label.length === 0) {
        log(
          "info",
          "walk back left — the Sushi Station label was on neither side; the character goes back where it stood"
        );
        await game.key(Key.LEFT, { holdTime: WALK_HOME_MS });
      }
    }
    if (label.length === 0) {
      log(
        "info",
        "teleport to the World 7 town — the Sushi Station label is not in view"
      );
      if ((await game.clickWhenSeen(MAP_BUTTON)) === null) {
        reasons.push(`attempt ${attempt}: no MAP button`);
        continue;
      }
      await game.click(WORLD_7_TAB, { times: 2 });
      await game.click(TELEPORT_BUTTON);
      label = await labelOf(await game.waitFor(TOWN_STATION));
    }
    if (label[0] === undefined) {
      reasons.push(`attempt ${attempt}: no Sushi Station label`);
      continue;
    }
    await game.click(label[0].point);
    const opened = await game.waitFor(STATION_TABS);
    if (
      (opened.sushiTab.length > 0 || opened.upgradeTab.length > 0) &&
      (await tabs())
    ) {
      log("info", `station opened — attempt ${attempt}`);
      return true;
    }
    reasons.push(`attempt ${attempt}: the station did not open`);
  }
  log(
    "error",
    `stop — the Sushi Station did not open in ${OPEN_ATTEMPTS} attempts (${reasons.join("; ")})`
  );
  return false;
};

/**
 * Turns MOVE mode off when the glove shows it on; false if it stays on.
 * Takes a cleanup Game too, so a cancelled Run can still turn it off.
 */
export const turnMoveOff = async (
  game: CleanupGame,
  log: StationLog,
  why = "the glove showed MOVE mode on"
): Promise<boolean> => {
  if ((await readMove(game)) !== "on") {
    return true;
  }
  await game.click(GLOVE, SUSHI_CLICK_OPTIONS);
  if ((await readMoveAfterClick(game, "off")) === "on") {
    log("error", "stop — MOVE mode stayed on after a click on the glove");
    return false;
  }
  log("info", `MOVE off — ${why}`);
  return true;
};

/**
 * Turns Tier Vision on when its button shows it off; false if it will not.
 * `why` is the reason logged with the click.
 */
export const turnTierVisionOn = async (
  game: Game,
  log: StationLog,
  why = "its button showed it off"
): Promise<boolean> => {
  const seen = await game.look(TIER_VISION);
  const off = seen.tiersOff[0];
  if (off === undefined) {
    if (seen.tiersOn.length > 0) {
      return true;
    }
    log("error", "stop — the Tier Vision button is not in view");
    return false;
  }
  await game.click(off.point);
  const confirm = await game.look(TIER_VISION);
  if (confirm.tiersOn.length === 0) {
    log("error", "stop — Tier Vision did not turn on");
    return false;
  }
  log("info", `Tier Vision on — ${why}`);
  return true;
};
