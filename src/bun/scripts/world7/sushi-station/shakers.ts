// the Cook Script's Shakers (#242, #222): the uses read from the panel, each use
// confirmed by its count or by the Board changing; the Board read after a
// Salt and compared with Salt's expected Prediction. The rules of when are
// in `@/shared/sushi/shakers`; this module carries them out.

import { type Board, slotName } from "@/shared/sushi/board";
import { CHAIN_BASE_MS } from "@/shared/sushi/planner";
import type { Creation, SaltLift } from "@/shared/sushi/rules";
import {
  SHAKER_KINDS,
  type ShakerHold,
  type ShakerInputs,
  type ShakerKind,
  type ShakerUse,
  saffronAfterPark,
  shakerFuel,
  shakerName,
  shakersAfterBursts,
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
  /** The inputs but the uses, which come from the panel. */
  inputs: Omit<ShakerInputs, "uses" | "board">;
  /** The Board on screen (the read with the Fires the Cook Script set). */
  onScreen: (board: Board) => Board;
  now?: () => number;
};

export type ShakersDone = {
  read: BoardRead;
  /** Fuel after the confirmed uses' expected Shake N' Bake fuel. */
  fuel: number;
  /** Uses the screen confirmed. */
  used: ShakerKind[];
  /** Salt's Combo as read; null without a Salt. */
  saltCombo: number | null;
  /** The lifts Salt's read showed, each a Creation of the Tier lifted to. */
  saltLifts: Creation[];
  /** A use the screen did not confirm: no more Shakers this Cycle. */
  stopped: boolean;
};

const holdLine = (h: ShakerHold): string =>
  `no ${shakerName(h.kind)} — ${h.reason}`;

/** Reads the panel; owned Shakers whose count was not read are logged and held. */
const readPanel = async (
  run: ShakerRun
): Promise<{ panel: SlotsRead; uses: Record<ShakerKind, number> }> => {
  const panel = await run.game.readSlots(shakerPanelRequest());
  const counts = shakerCounts(panel);
  const uses = { salt: 0, pepper: 0, saffron: 0 };
  for (const kind of SHAKER_KINDS) {
    const n = counts[kind];
    if (n === null && run.inputs.owned[kind]) {
      run.log(
        "warn",
        `no ${shakerName(kind)} — its use count was not read on the panel`
      );
    }
    uses[kind] = n ?? 0;
  }
  return { panel, uses };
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
    counted: !after.timedOut,
    was,
    line: after.timedOut
      ? `a free use, the count stayed ${was}`
      : `count ${was} -> ${now ?? "?"}`,
  };
};

const unconfirmed = (run: ShakerRun, kind: ShakerKind, count: number | null) =>
  run.log(
    "warn",
    `${shakerName(kind)} — clicked, but neither its count (${count ?? "?"}) nor the ${kind === "saffron" ? "bucks" : "Board"} changed: no more Shakers this Cycle`
  );

/** Salt and Pepper on the Board after the Bursts, one each, as the rules decide. */
export const useShakersAfterBursts = async (
  run: ShakerRun
): Promise<ShakersDone> => {
  let { panel, uses } = await readPanel(run);
  let read = run.read;
  const plan = shakersAfterBursts({
    ...run.inputs,
    uses,
    board: run.onScreen(read.board),
  });
  for (const h of plan.held) {
    run.log("info", holdLine(h));
  }
  let fuel = run.inputs.fuel.fuel;
  const used: ShakerKind[] = [];
  let saltCombo: number | null = null;
  let saltLifts: Creation[] = [];
  for (const use of plan.uses) {
    run.log("info", `${use.decision} — ${use.reason}`);
    const done =
      use.kind === "salt"
        ? await saltOnce(run, use, panel, read)
        : await pepperOnce(run, panel, read);
    panel = done.panel;
    read = done.read;
    if (!done.confirmed) {
      return { read, fuel, used, saltCombo, saltLifts, stopped: true };
    }
    used.push(use.kind);
    fuel += shakerFuel(run.inputs.fuel);
    if (use.kind === "salt") {
      saltCombo = done.combo;
      saltLifts = done.lifted;
    }
  }
  return { read, fuel, used, saltCombo, saltLifts, stopped: false };
};

type Once = {
  panel: SlotsRead;
  read: BoardRead;
  confirmed: boolean;
  combo: number;
  /** Salt's lifts as read (empty for Pepper). */
  lifted: Creation[];
};

const saltOnce = async (
  run: ShakerRun,
  use: ShakerUse,
  panel: SlotsRead,
  before: BoardRead
): Promise<Once> => {
  const lifts = (use.salt?.lifts ?? []).filter((l) => l.to > l.from);
  const watch = lifts.map((l) => l.position);
  const now = run.now ?? Date.now;
  const predicted = saltPredictedLifts(lifts);
  const wait = predicted === 0 ? 0 : SALT_SETTLE_MS;
  const clickedAt = now();
  const { after, counted, was, line } = await click(run, "salt", panel);
  run.reader.acted(watch);
  let read = await run.reader.read({
    until: { previous: before.read, watch, timeoutMs: SALT_WAIT_MS },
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
    return { panel: after, read, confirmed: false, combo: 0, lifted: [] };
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
        .join(", ")}; the read Board is played on`
    );
  }
  return {
    panel: after,
    read,
    confirmed: true,
    combo,
    lifted: lifted.map((l) => ({ tier: l.to, position: l.position })),
  };
};

const pepperOnce = async (
  run: ShakerRun,
  panel: SlotsRead,
  read: BoardRead
): Promise<Once> => {
  const { after, counted, was, line } = await click(run, "pepper", panel);
  if (counted) {
    run.log("info", `Pepper — ${line}`);
    return { panel: after, read, confirmed: true, combo: 0, lifted: [] };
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
    return { panel: after, read, confirmed: false, combo: 0, lifted: [] };
  }
  run.log("info", `Pepper — ${line}; the Board showed its rolls`);
  return { panel: after, read, confirmed: true, combo: 0, lifted: [] };
};

/** Saffron on the parked Board, as the rules decide. */
export const useSaffronAfterPark = async (
  run: ShakerRun
): Promise<{ used: boolean; fuel: number; stopped: boolean }> => {
  const { panel, uses } = await readPanel(run);
  const decision = saffronAfterPark({
    ...run.inputs,
    uses,
    board: run.onScreen(run.read.board),
  });
  const fuel = run.inputs.fuel.fuel;
  if (decision === null) {
    return { used: false, fuel, stopped: false };
  }
  if (decision.kind === "hold") {
    run.log("info", holdLine(decision.hold));
    return { used: false, fuel, stopped: false };
  }
  run.log("info", `${decision.use.decision} — ${decision.use.reason}`);
  const { after, counted, was, line } = await click(run, "saffron", panel);
  if (!counted && !bucksChanged(panel, after)) {
    unconfirmed(run, "saffron", was);
    return { used: false, fuel, stopped: true };
  }
  run.log("info", `Saffron — ${line}${counted ? "" : "; the bucks changed"}`);
  return {
    used: true,
    fuel: fuel + shakerFuel(run.inputs.fuel),
    stopped: false,
  };
};
