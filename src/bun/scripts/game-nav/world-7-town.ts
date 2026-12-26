// The menu of the World 7 town that opens the Sushi Station and its neighbours
// (#209, #244, #294): its Sushi Station label brought into view from wherever
// the character is. A click on the label opens the station; the menu's other
// buttons lie at a fixed place from it (#539).

import type {
  Game,
  Point,
  Sighting,
  SightingsOf,
  Target,
} from "../../game/game";
import { type CancellationToken, delay } from "../../utils/cancellation-token";
import { Key } from "../keys";
import { closeLavaMessage } from "./lava-message";
import { closePanels, teleportToWorld7 } from "./world-map";

const STATION_PATH = "ui/map/world-7/sushi-station";

/**
 * The "Sushi Station" label the World 7 town draws over the paper stack
 * (#209, #294); a click on it opens the station. Only its white text is
 * matched (pixels of S <= 30 and V >= 200): the sea and cliffs behind it
 * change as the camera pans, and they broke the colour templates of the
 * stack and its option. With the character on the stack the game draws a
 * chat bubble there instead, and the label is not shown.
 */
export const STATION_LABEL: Target = {
  image: `${STATION_PATH}/sushi_station_label`,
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
  image: `${STATION_PATH}/paper_stack`,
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

/**
 * Where the Sushi Station label is, with nothing over it: as the World 7 town
 * shows it, else after Escape closes open panels, and a walk to either side
 * when `walks`; else after MAP, WORLD 7, TELEPORT. The reason when it does not
 * come into view, or the game menu does not close. The click, and the look for what it opens, are the caller's.
 */
export const findTownLabel = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info" | "warn", msg: string) => void,
  { walks }: { walks: boolean }
): Promise<Point | string> => {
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

  let label = await game.look(STATION_LABEL);
  if (label.length === 0) {
    if (!(await closePanels(game, token, log))) {
      return "the game menu did not close: close it in the game";
    }
    // A world map left open hid the message's X until now (#393).
    await closeLavaMessage(game, token, log);
    label = await labelOf(await game.look(TOWN_STATION));
  }
  // TELEPORT within the town does not move a character that hides the
  // label, so a caller's first try walks it off first, to either side (#294).
  if (label.length === 0 && walks) {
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
    if (!(await teleportToWorld7(game))) {
      return "no MAP button";
    }
    label = await labelOf(await game.waitFor(TOWN_STATION));
  }
  return label[0]?.point ?? "no Sushi Station label";
};
