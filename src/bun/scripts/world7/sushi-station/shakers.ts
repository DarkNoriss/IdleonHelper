// One use of a Shaker for the Spice Script (#222, #242, ADR 0120): the uses read
// from the panel, the use confirmed by its count or by the Board or the bucks
// changing, and the Board read after a Salt and compared with its Prediction.
// The rules of when are in `@/shared/sushi/shakers`; this carries them out.

import { slotName } from "@/shared/sushi/board";
import { CHAIN_BASE_MS } from "@/shared/sushi/planner";
import type { SaltLift } from "@/shared/sushi/rules";
import {
  isUse,
  SHAKER_KINDS,
  type ShakerInputs,
  type ShakerKind,
  type ShakerUse,
  shakerName,
  shakerNow,
} from "@/shared/sushi/shakers";
import type {
  Game,
  Point,
  ReadSlotsRequest,
  SlotsRead,
} from "../../../game/game";
import type { BoardRead, BoardReader } from "./board-reader";
import { boardRequest, TIER_LABEL } from "./board-reader";
import type { StationLog } from "./station";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";

/** The Shaker buttons (#209, #222 live clicks). */
export const SHAKER_BUTTON: Readonly<Record<ShakerKind, Point>> = {
  salt: { x: 833, y: 145 },
  pepper: { x: 883, y: 145 },
  saffron: { x: 930, y: 145 },
};

/**
 * Where each use count reads with the Tier label rule: its ones digit ends
 * at x + 19, its fill starts at y + 9 (measured on #209's SUSHI tab Frame,
 * counts 11 / 12 / 13).
 */
export const SHAKER_COUNT: Readonly<Record<ShakerKind, Point>> = {
  salt: { x: 836, y: 156 },
  pepper: { x: 884, y: 156 },
  saffron: { x: 932, y: 156 },
};

/** Tiles over the bucks owned text (#209: 760-950, 85-115): Saffron's free use shows there. */
export const BUCKS_TILES: readonly Point[] = [780, 820, 860, 900, 940].map(
  (x) => ({ x, y: 100 })
);

/** How long a use's count gets to change (untested live; tune there). */
export const SHAKER_CONFIRM_MS = 1500;
/** How long the Board gets to show Salt's lifts after its count read. */
export const SALT_WAIT_MS = 2000;
/**
 * How long after the Salt click nothing else is sent unless the read shows
 * every predicted lift. Salt lifts every winning sushi in one engine step
 * (game code), so this does not grow with the lifts: it is the new sprites'
 * pop-in, which grows from 15% to 100% over 1.7 s with the engine's
 * elasticOut and stays within 5% of its size from 0.70 s on (game code),
 * plus `CHAIN_BASE_MS`.
 */
export const SALT_SETTLE_MS = 700 + CHAIN_BASE_MS;

/**
 * The lifts Salt is predicted to make: its sure ones and the expected number
 * of the others, rounded. With any, Salt waits `SALT_SETTLE_MS`.
 */
export const saltPredictedLifts = (lifts: readonly SaltLift[]): number =>
  Math.round(
    lifts.filter((l) => l.to > l.from).reduce((sum, l) => sum + l.chance, 0)
  );

const countIndex = (kind: ShakerKind): number => SHAKER_KINDS.indexOf(kind);
const BUCKS_FROM = SHAKER_KINDS.length;

/**
 * The ones digit's accepted distance on the panel. The counts sit on the
 * scene behind the station, not on a Slot: over the bright sea (#244 pass 6)
 * their outlines meet bright pixels, and Salt's 8 read at distance 3 (next
 * best 6), Pepper's 2 at 5 (next best 14). Over a dark scene both read at 0-2.
 */
export const SHAKER_COUNT_MAX_DISTANCE = 5;

/** The panel read: the three use counts, then the bucks tiles. */
export const shakerPanelRequest = (): ReadSlotsRequest => ({
  positions: [...SHAKER_KINDS.map((k) => SHAKER_COUNT[k]), ...BUCKS_TILES],
  label: {
    ...TIER_LABEL,
    last: { ...TIER_LABEL.last, maxDistance: SHAKER_COUNT_MAX_DISTANCE },
    maxGlyphs: 3,
  },
  sample: { x: 0, y: 0 },
  region: { width: 41, height: 41, brightV: 185 },
});

/** The use counts on the panel; null where none was read. */
export const shakerCounts = (
  read: SlotsRead
): Record<ShakerKind, number | null> => ({
  salt: read.slots[countIndex("salt")]?.value ?? null,
  pepper: read.slots[countIndex("pepper")]?.value ?? null,
  saffron: read.slots[countIndex("saffron")]?.value ?? null,
});

const bucksChanged = (a: SlotsRead, b: SlotsRead): boolean =>
  BUCKS_TILES.some(
    (_, i) => a.slots[BUCKS_FROM + i]?.mask !== b.slots[BUCKS_FROM + i]?.mask
  );

export type ShakerRun = {
  game: Game;
  reader: BoardReader;
  /** The Board as last read. */
  read: BoardRead;
  log: StationLog;
  /** The inputs but the uses and the Board, which come from the screen. */
  inputs: Omit<ShakerInputs, "uses" | "board">;
  /** Called right before the click. */
  onSend?: () => void;
  now?: () => number;
};

/** What became of the one use: `unread`, its count does not read, so nothing
 *  was sent; `unconfirmed`, it was clicked and the screen showed no change. */
export type ShakerOutcome = "used" | "held" | "unread" | "unconfirmed";

/** The use counts on the panel, or null, said, when that of `kind` does not read. */
export const readUses = async (
  { game, log }: Pick<ShakerRun, "game" | "log">,
  kind: ShakerKind
): Promise<{ panel: SlotsRead; uses: ShakerInputs["uses"] } | null> => {
  const panel = await game.readSlots(shakerPanelRequest());
  const left = shakerCounts(panel)[kind];
  if (left === null) {
    log(
      "error",
      `stop — the use count of ${shakerName(kind)} was not read on the panel`
    );
    return null;
  }
  return { panel, uses: { salt: 0, pepper: 0, saffron: 0, [kind]: left } };
};

/** One use of `kind` on the Board as read, if it gains something now. No other
 *  Shaker is clicked. */
export const useShaker = async (
  run: ShakerRun,
  kind: ShakerKind
): Promise<ShakerOutcome> => {
  const read = await readUses(run, kind);
  if (read === null) {
    return "unread";
  }
  const { panel, uses } = read;
  const choice = shakerNow(kind, {
    ...run.inputs,
    uses,
    board: run.read.board,
  });
  if (!isUse(choice)) {
    run.log("info", `no ${shakerName(kind)} — ${choice.reason}`);
    return "held";
  }
  run.log("info", `${choice.decision} — ${choice.reason}`);
  const isSeen =
    kind === "salt"
      ? await saltOnce(run, choice, panel)
      : kind === "pepper"
        ? await pepperOnce(run, panel)
        : await saffronOnce(run, panel);
  return isSeen ? "used" : "unconfirmed";
};

/** Clicks a Shaker and waits for its count; returns the panel after. */
const click = async (
  run: ShakerRun,
  kind: ShakerKind,
  panel: SlotsRead
): Promise<{
  after: SlotsRead;
  counted: boolean;
  was: number | null;
  line: string;
}> => {
  run.onSend?.();
  await run.game.click(SHAKER_BUTTON[kind], SUSHI_CLICK_OPTIONS);
  const after = await run.game.readSlots({
    ...shakerPanelRequest(),
    until: {
      previous: panel.slots,
      watch: [countIndex(kind)],
      timeoutMs: SHAKER_CONFIRM_MS,
    },
  });
  const was = shakerCounts(panel)[kind];
  const now = shakerCounts(after)[kind];
  return {
    after,
    // A count that no longer reads proves nothing.
    counted: !after.timedOut && now !== null,
    was,
    line: after.timedOut
      ? `a free use, the count stayed ${was}`
      : `count ${was} -> ${now ?? "?"}`,
  };
};

const unconfirmed = (run: ShakerRun, kind: ShakerKind, count: number | null) =>
  run.log(
    "error",
    `stop — ${shakerName(kind)} was clicked, but neither its count (${count ?? "?"}) nor the ${kind === "saffron" ? "bucks" : "Board"} changed`
  );

/** Each says whether the screen showed the use. */
const saltOnce = async (
  run: ShakerRun,
  use: ShakerUse,
  panel: SlotsRead
): Promise<boolean> => {
  const lifts = (use.salt?.lifts ?? []).filter((l) => l.to > l.from);
  const watch = lifts.map((l) => l.position);
  const now = run.now ?? Date.now;
  const predicted = saltPredictedLifts(lifts);
  const wait = predicted === 0 ? 0 : SALT_SETTLE_MS;
  const clickedAt = now();
  const { counted, was, line } = await click(run, "salt", panel);
  run.reader.acted(watch);
  let read = await run.reader.read({
    until: { previous: run.read.read, watch, timeoutMs: SALT_WAIT_MS },
  });
  const tierAt = (at: number) => {
    const p = read.board.positions[at];
    return p?.kind === "slot" ? p.sushi : null;
  };
  const sure = lifts.filter((l) => l.chance === 1);
  const shown = () => lifts.filter((l) => tierAt(l.position) === l.to);
  /** Every sure lift and as many as predicted show. */
  const whole = () =>
    sure.every((l) => tierAt(l.position) === l.to) &&
    shown().length >= predicted;
  // Salt's chain wait (#205): its lifts may still be landing, so nothing is
  // sent until the wait is out, unless the read shows them all.
  while (!read.read.timedOut && !whole()) {
    const left = clickedAt + wait - now();
    const outstanding = lifts.filter((l) => tierAt(l.position) !== l.to);
    const tail =
      outstanding.findLast((l) => l.chance === 1) ?? outstanding.at(-1);
    if (left <= 0 || tail === undefined) {
      break;
    }
    read = await run.reader.read({
      until: { previous: read.read, watch: [tail.position], timeoutMs: left },
    });
  }
  const waitText =
    wait === 0
      ? ""
      : `; Salt wait ${wait} ms for ${predicted} lift${predicted === 1 ? "" : "s"}, ended after ${now() - clickedAt} ms with ${shown().length} seen`;
  const lifted = shown();
  const sureLifted = lifted.filter((l) => l.chance === 1).length;
  const lucky = lifted.length - sureLifted;
  const combo = lifted.reduce((sum, l) => sum + l.to, 0);
  if (!counted && lifted.length === 0) {
    unconfirmed(run, "salt", was);
    return false;
  }
  run.log(
    "info",
    `Salt — ${line}; read ${lifted.length} lift${lifted.length === 1 ? "" : "s"}: ${sureLifted} of ${sure.length} sure, ${lucky} of ${lifts.length - sure.length} by chance (${(use.salt?.lifts ?? []).reduce((s, l) => s + (l.to > l.from ? l.chance : 0), 0).toFixed(1)} expected); its Combo ${combo}${waitText}`
  );
  const missed = sure.filter((l) => tierAt(l.position) !== l.to);
  if (missed.length > 0) {
    run.log(
      "warn",
      `Salt — the Board differs from the Prediction: ${missed
        .map((l) => `${slotName(l.position)} T${l.from} -> T${l.to} not seen`)
        .join(", ")}`
    );
  }
  return true;
};

const pepperOnce = async (
  run: ShakerRun,
  panel: SlotsRead
): Promise<boolean> => {
  const { read } = run;
  const { counted, was, line } = await click(run, "pepper", panel);
  if (counted) {
    run.log("info", `Pepper — ${line}`);
    return true;
  }
  // A free use: the Perfecto stamps or "Nope"s on the pieces change their pixels.
  const occupied = read.board.positions.flatMap((p, at) =>
    p.kind === "slot" && p.sushi !== null ? [at] : []
  );
  const board = await run.game.readSlots({
    ...boardRequest(),
    until: {
      previous: read.read.slots,
      watch: occupied,
      timeoutMs: SHAKER_CONFIRM_MS,
      compare: "pixels",
    },
  });
  if (board.timedOut) {
    unconfirmed(run, "pepper", was);
    return false;
  }
  run.log("info", `Pepper — ${line}; the Board showed its rolls`);
  return true;
};

const saffronOnce = async (
  run: ShakerRun,
  panel: SlotsRead
): Promise<boolean> => {
  const { after, counted, was, line } = await click(run, "saffron", panel);
  if (!counted && !bucksChanged(panel, after)) {
    unconfirmed(run, "saffron", was);
    return false;
  }
  run.log("info", `Saffron — ${line}${counted ? "" : "; the bucks changed"}`);
  return true;
};
