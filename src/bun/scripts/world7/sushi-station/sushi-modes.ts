// The Sushi Station Script's manual modes (#236, ADR 0009, ADR 0012): each
// opens the station, turns MOVE mode off and Tier Vision on, then carries a
// plan out predict-and-verify: after each drag it waits on the Slots the step
// touches, compares the whole read with the step's Prediction, goes on while
// they agree and plans again from the read Board when they do not.

import { parseSushiStation } from "@/parsers/sushi-station";
import {
  type Board,
  boardDiff,
  type BoardDifference,
  COLUMNS,
  contextFromSave,
  defaultContext,
  highestOn,
  type Sushi,
  type SushiContext,
} from "@/shared/sushi/board";
import {
  bottleneck,
  describeBottleneck,
  emptySlots,
  FIRE,
  fireRule,
  fuelCost,
  fuelGen,
  parkedLayout,
  type StationModel,
  stationModelFromSave,
} from "@/shared/sushi/optimizer";
import {
  createUpgradeOverlay,
  type UpgradeOverlay,
} from "@/shared/sushi/overlay";
import {
  DEFAULT_BUDGET,
  DEFAULT_TIMING,
  type Objective,
  plan,
  progressObjective,
  stepMs,
  sushiProgress,
} from "@/shared/sushi/planner";
import type { Lift } from "@/shared/sushi/rules";
import { planPark } from "@/shared/sushi/sort";
import type {
  SushiMode,
  SushiSettings,
  SushiUpgradeBuy,
} from "@/types/scripts";
import type { Game, Target } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import type { CancellationToken } from "../../../utils/cancellation-token";
import {
  type BoardRead,
  type BoardReader,
  createBoardReader,
  slotPositions,
  type SushiSave,
  sushiSaveOf,
} from "./board-reader";
import { fireName, readFires, setFires } from "./fires";
import { shopVisit } from "./shop";
import {
  openStation,
  type StationLog,
  turnMoveOff,
  turnTierVisionOn,
} from "./station";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station-constants";

export type { SushiMode, SushiSettings, SushiUpgradeBuy };
export const SUSHI_MODES: readonly SushiMode[] = [
  "merge",
  "wind",
  "park",
  "upgrade",
];

/**
 * Auto's confirmed purchases laid over the Save, kept across Runs (an Auto
 * Cycle is one Run) until a Save shows them or the Save wins.
 */
export const upgradeOverlay: UpgradeOverlay = createUpgradeOverlay();

/** Time past a step's expected duration that its first verify read waits. */
export const VERIFY_MARGIN_MS = 1500;
/** Further reads while the read still differs and keeps changing (an animation). */
export const SETTLE_READS = 3;
/** Drags in a row the game takes no notice of before the Run stops. */
export const DROPPED_DRAGS_LIMIT = 3;
/** Plans in one Run at most; a guard against a Board that never settles. */
export const MAX_PLANS = 200;

/** A step the Script carries out: a drag and the Board the rules predict. */
export type CarriedStep = {
  readonly kind: "merge" | "move" | "swap";
  readonly from: number;
  readonly to: number;
  /** The Wind chain of a Merge; none for a Move or a Swap. */
  readonly lifts?: readonly Lift[];
  readonly prediction: Board;
};

/**
 * The Slots a step's verify read watches: source, target, the predicted
 * Wind chain and, for a Merge, the Slot one past it (where a chain the rules
 * did not predict would go on).
 */
export const watchOf = (step: CarriedStep): number[] => {
  const watch = [
    step.from,
    step.to,
    ...(step.lifts ?? []).map((l) => l.position),
  ];
  if (step.kind === "merge") {
    const next = (step.lifts?.at(-1)?.position ?? step.to) + 1;
    if (next < step.prediction.positions.length) {
      watch.push(next);
    }
  }
  return [...new Set(watch)];
};

/** How long a step's first verify read waits for a watched Slot to change. */
export const verifyTimeoutOf = (step: CarriedStep): number =>
  stepMs(DEFAULT_TIMING, { lifts: step.lifts ?? [] }) + VERIFY_MARGIN_MS;

/** How long each settle read waits for a still-differing Slot to change. */
export const settleTimeoutOf = (step: CarriedStep): number =>
  stepMs(DEFAULT_TIMING, { lifts: step.lifts ?? [] });

export type ModeLog = StationLog;

export type ModeRun = {
  game: Game;
  save: RunSave;
  token: CancellationToken;
  mode: SushiMode;
  log: ModeLog;
  now?: () => number;
  /** Where Frames with Unreadable Slots are kept. */
  frameDir?: string;
  /** The player's settings; each defaults to on. */
  settings?: SushiSettings;
  /** The `upgrade` mode's one-shot buy list. */
  buys?: readonly SushiUpgradeBuy[];
  /** Defaults to the app's `upgradeOverlay`. */
  overlay?: UpgradeOverlay;
  /** Doubler mode's Target; null (default) when it has no template. */
  doubler?: Target | null;
};

export const cellName = (at: number): string =>
  `r${Math.floor(at / COLUMNS)}c${at % COLUMNS}`;

const sushiText = (s: Sushi | "locked"): string =>
  s === null
    ? "empty"
    : s === "unreadable"
      ? "?"
      : s === "locked"
        ? "locked"
        : `T${s}`;

const describeDiff = (diff: readonly BoardDifference[]): string =>
  `${diff
    .map(
      (d) =>
        `${cellName(d.position)} ${sushiText(d.read)}/${sushiText(d.predicted)}`
    )
    .join(" ")} (read/predicted)`;

const plural = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

/** Merge mode's objective: as many Merges as the plan can make; Wind lifts count for nothing. */
const mergeObjective: Objective = {
  name: "merge",
  score: (node) => [node.merges],
};

type Outcome =
  | { kind: "done"; read: BoardRead; merges: number; moves: number }
  | {
      kind: "mismatch";
      read: BoardRead;
      merges: number;
      moves: number;
      line: string;
      dropped: boolean;
    };

/**
 * Carries steps out from the Board `start` was read as. After each drag the
 * read waits for a watched Slot to change, then is compared whole with the
 * step's Prediction; a read that still differs and keeps changing is read
 * again (an animation in progress) up to `SETTLE_READS` times.
 */
const carryOut = async (
  steps: readonly CarriedStep[],
  start: BoardRead,
  game: Game,
  reader: BoardReader,
  onMerge: () => void
): Promise<Outcome> => {
  const points = slotPositions();
  let read = start;
  let merges = 0;
  let moves = 0;
  for (const [i, step] of steps.entries()) {
    const before = read;
    await game.drag(points[step.from]!, points[step.to]!, SUSHI_DRAG_OPTIONS);
    reader.acted([
      step.from,
      step.to,
      ...(step.lifts ?? []).map((l) => l.position),
    ]);
    if (step.kind === "merge") {
      merges++;
      onMerge();
    } else {
      moves++;
    }
    read = await reader.read({
      until: {
        previous: before.read,
        watch: watchOf(step),
        timeoutMs: verifyTimeoutOf(step),
      },
    });
    let diff = boardDiff(read.board, step.prediction);
    for (
      let settle = 0;
      diff.length > 0 && !read.read.timedOut && settle < SETTLE_READS;
      settle++
    ) {
      read = await reader.read({
        until: {
          previous: read.read,
          watch: diff.map((d) => d.position),
          timeoutMs: settleTimeoutOf(step),
        },
      });
      diff = boardDiff(read.board, step.prediction);
    }
    if (diff.length > 0) {
      const dropped = boardDiff(read.board, before.board).length === 0;
      if (dropped) {
        // The drag did nothing: not a Merge, nothing to count.
        if (step.kind === "merge") {
          merges--;
        } else {
          moves--;
        }
      }
      const what = `step ${i + 1} of ${steps.length} (${step.kind} ${cellName(step.from)} onto ${cellName(step.to)})`;
      return {
        kind: "mismatch",
        read,
        merges,
        moves,
        dropped,
        line: dropped
          ? `re-plan — ${what}: nothing on the Board changed, the drag was not taken`
          : `re-plan — ${what}: the read differs from the Prediction at ${describeDiff(diff)}`,
      };
    }
  }
  return { kind: "done", read, merges, moves };
};

/** Plate and Fire effects at their base, for a park with no Save. */
const BASE_EFFECTS = { slotEffectBase: 1, fireEffectBase: 1 } as const;

const modelOf = (snapshot: SaveSnapshot | null): StationModel | null => {
  if (snapshot === null) {
    return null;
  }
  const station = parseSushiStation(snapshot.save);
  return station === null ? null : stationModelFromSave(station);
};

const columnsText = (columns: readonly number[]): string =>
  columns.length === 0
    ? "no column"
    : `column${columns.length === 1 ? "" : "s"} ${columns.map((c) => c + 1).join(", ")}`;

/**
 * The Fires of a park: read from the screen, then, with "Let Auto set
 * Fires" on and a Save for the fuel, set by the Fire rule (ADR 0010).
 * Returns the Fires as last seen.
 */
const parkFires = async (
  game: Game,
  board: Board,
  save: SushiSave | null,
  model: StationModel | null,
  settings: SushiSettings,
  log: ModeLog
): Promise<number[]> => {
  const shown = await readFires(game);
  if (settings.letAutoSetFires === false) {
    log("info", "Fires left as they are — Let Auto set Fires is off");
    return shown;
  }
  if (save === null || model === null) {
    log(
      "info",
      "Fires left as they are — no Save, so no fuel and no Bottleneck to set them by"
    );
    return shown;
  }
  if (!model.firesOwned.includes(FIRE.barium)) {
    log(
      "info",
      "Fires left as they are — Barium Firelighter is not owned (Save), so no Fire can be green"
    );
    return shown;
  }
  const onScreen: Board = { ...board, fires: shown };
  const cookTier = Math.max(1, save.stats[4] ?? 1);
  const state = {
    fuel: save.stats[0] ?? 0,
    cost: fuelCost(cookTier),
    gen: fuelGen(model, onScreen),
    cap: model.fuelCap,
    emptySlots: emptySlots(onScreen),
  };
  const b = bottleneck(state);
  const plan = fireRule(onScreen, model, b);
  const green = new Set(plan.green.columns);
  const others = [
    ...new Set(plan.fires.filter((f, c) => !green.has(c) && f !== FIRE.none)),
  ];
  const changes = plan.fires.filter((f, c) => f !== shown[c]).length;
  log(
    "info",
    `Fires — green under ${columnsText(plan.green.columns)} (${(plan.green.share * 100).toFixed(1)}% of sushi bucks)${
      others.length > 0
        ? `, ${others.map(fireName).join("/")} under the rest`
        : ""
    }: ${describeBottleneck(b, state)}; ${changes === 0 ? "already set" : `${plural(changes, "Fire")} to change`}`
  );
  if (changes === 0) {
    return shown;
  }
  return setFires(game, shown, plan.fires, model.firesOwned, log);
};

const contextOf = (save: SushiSave | null, board: Board): SushiContext =>
  save === null
    ? defaultContext(highestOn(board), { wind: false, comboMeter: false })
    : contextFromSave(save, board);

/**
 * Runs one manual mode: `merge` (plain Merging, Wind lifts not planned for),
 * `wind` (Merges planned for Wind chains; refused without Heat of the East
 * Wind) or `park` (sort descending over the owned Slots, never Merging).
 */
export const runSushiMode = async (run: ModeRun): Promise<void> => {
  const { game, token, mode } = run;
  const now = run.now ?? Date.now;
  const log: ModeLog = (level, msg) => run.log(level, `sushi-${mode}: ${msg}`);

  const snapshot = run.save.latest();
  const save = sushiSaveOf(snapshot);
  if (mode !== "park" && save === null) {
    log(
      "error",
      mode === "upgrade"
        ? "stop — no Save yet: upgrade needs it for levels, prices and the Research gate"
        : `stop — no Save yet: ${mode} needs it for Heat of the East Wind and the highest Tier ever`
    );
    return;
  }
  if (mode === "wind" && !contextFromSave(save!).windOwned) {
    log(
      "warn",
      "refused — Heat of the East Wind is not owned (Save), so a Merge lifts nothing; use merge"
    );
    return;
  }

  if (!(await openStation(game, token, log))) {
    return;
  }
  if (!(await turnMoveOff(game, log))) {
    return;
  }
  if (!(await turnTierVisionOn(game, log))) {
    return;
  }

  if (mode === "upgrade") {
    await runUpgrade(run, snapshot!, log, now);
    return;
  }

  const reader = createBoardReader({
    game,
    save: run.save,
    log: (level, msg) => log(level, msg),
    now,
    ...(run.frameDir === undefined ? {} : { frameDir: run.frameDir }),
  });

  let read = await reader.read();
  if (read.tierVisionOff) {
    if (
      !(await turnTierVisionOn(
        game,
        log,
        "most sushi on the Board showed no Tier label"
      ))
    ) {
      return;
    }
    read = await reader.read();
    if (read.tierVisionOff) {
      log(
        "error",
        "stop — most sushi still show no readable Tier label with Tier Vision on"
      );
      return;
    }
  }

  const model = modelOf(snapshot);
  const fires =
    mode === "park"
      ? await parkFires(game, read.board, save, model, run.settings ?? {}, log)
      : null;

  const cookTier = Math.max(1, save?.stats[4] ?? 1);
  const objective =
    mode === "wind"
      ? progressObjective({ slotWorth: sushiProgress(cookTier) })
      : mergeObjective;

  let lastMergeAt: number | null = null;
  let plans = 0;
  let replans = 0;
  let merges = 0;
  let moves = 0;
  let dropped = 0;
  let ending = "";

  while (ending === "") {
    token.throwIfCancelled();
    if (plans >= MAX_PLANS) {
      log("error", `stop — ${MAX_PLANS} plans and the Board is still not done`);
      break;
    }
    // The Save's highest Tier, raised by any higher Tier made this Run (it stays on the Board).
    const context = contextOf(save, read.board);

    let steps: readonly CarriedStep[];
    if (fires !== null) {
      const onScreen: Board = { ...read.board, fires };
      const layout = parkedLayout(onScreen, model ?? BASE_EFFECTS);
      steps = planPark(onScreen, context, layout.order);
      if (steps.length === 0) {
        ending = "the Board is in the Parked layout";
        break;
      }
      log(
        "info",
        `park — ${plural(steps.length, "Move/Swap")} put the highest sushi on the best Plate x Fire Slots, the rest in the orange columns first`
      );
    } else {
      const since =
        lastMergeAt !== null &&
        now() - lastMergeAt < DEFAULT_TIMING.comboWindowMs
          ? now() - lastMergeAt
          : undefined;
      let result = plan(read.board, context, objective, {
        ...DEFAULT_BUDGET,
        ...(since === undefined ? {} : { msSinceLastMerge: since }),
      });
      if (result.kind === "burst-ended") {
        log("info", `Burst ended — ${result.reason}`);
        lastMergeAt = null;
        result = plan(read.board, context, objective, DEFAULT_BUDGET);
      }
      if (result.kind !== "plan") {
        break; // unreachable: a fresh plan never ends a Burst
      }
      steps = result.steps;
      if (steps.length === 0) {
        ending =
          mode === "merge"
            ? "no pair left to Merge"
            : "no Merge gains Progress or frees a Slot";
        break;
      }
      const planned = steps.filter((s) => s.kind === "merge").length;
      log(
        "info",
        mode === "merge"
          ? `plan — ${plural(planned, "Merge")}${steps.length > planned ? ` and ${plural(steps.length - planned, "Move/Swap")}` : ""}: pairs on the Board`
          : `plan — ${plural(planned, "Merge")}${steps.length > planned ? ` and ${plural(steps.length - planned, "Move/Swap")}` : ""}: +${result.progressGained} Progress from Wind lifts${context.comboMeterOwned ? `, Combo ${result.comboScore}` : ""}`
      );
    }
    plans++;

    const outcome = await carryOut(steps, read, game, reader, () => {
      lastMergeAt = now();
    });
    read = outcome.read;
    merges += outcome.merges;
    moves += outcome.moves;
    if (outcome.kind === "mismatch") {
      replans++;
      log("info", outcome.line);
      dropped = outcome.dropped ? dropped + 1 : 0;
      if (dropped >= DROPPED_DRAGS_LIMIT) {
        log(
          "error",
          `stop — the game took none of the last ${DROPPED_DRAGS_LIMIT} drags`
        );
        break;
      }
    } else {
      dropped = 0;
    }
  }

  const unreadable = reader.unreadableSlots();
  const done = `${plural(merges, "Merge")} and ${plural(moves, "Move/Swap")} in ${plural(plans, "plan")}, ${plural(replans, "re-plan")}`;
  log(
    unreadable.length > 0 ? "warn" : "info",
    `${ending === "" ? "ended" : "done"} — ${done}${ending === "" ? "" : `; ${ending}`}${
      unreadable.length > 0
        ? `; Unreadable Slots ${unreadable
            .map(
              (u) => `${cellName(u.position)}${u.frame ? ` (${u.frame})` : ""}`
            )
            .join(" ")}`
        : ""
    }`
  );
};

/** The `upgrade` mode: buys the Run args' list once, each purchase confirmed on screen. */
const runUpgrade = async (
  run: ModeRun,
  snapshot: SaveSnapshot,
  log: ModeLog,
  now: () => number
): Promise<void> => {
  const station = parseSushiStation(snapshot.save);
  const buys = run.buys ?? [];
  if (station === null) {
    log("error", "stop — the Save holds no Sushi Station");
    return;
  }
  if (buys.length === 0) {
    log("info", "done — the buy list is empty");
    return;
  }
  const result = await shopVisit({
    game: run.game,
    token: run.token,
    log,
    now,
    station,
    receivedAt: snapshot.receivedAt,
    overlay: run.overlay ?? upgradeOverlay,
    reserveHours: run.settings?.reserveHours ?? 0,
    list: buys,
    doubler: run.doubler ?? null,
  });
  log(
    result.refused > 0 ? "warn" : "info",
    `done — ${plural(result.purchases, "purchase")} of ${plural(buys.length, "listed level")}${result.refused > 0 ? `, ${plural(result.refused, "row")} took no click` : ""}`
  );
};
