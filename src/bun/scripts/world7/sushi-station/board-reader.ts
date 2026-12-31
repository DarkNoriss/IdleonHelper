// The Sushi Board reader (ADR 0008): reads the Board from its Tier labels
// with the generic `readSlots` op and turns the read into Slot states, then
// into the rules module's Board with the Save beside it. The screen wins for
// input; the Save gives Plates and Fires, labels an Unreadable Slot only when
// it is newer than the Script's last action there, and is cross-checked.

import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CLOUD_WRITE_INTERVAL_MS } from "@/shared/save-lag";
import {
  type Board,
  COLUMNS,
  POSITIONS,
  type Position,
  type Sushi,
  TOP_TIER,
  slotName,
} from "@/shared/sushi/board";
import type {
  Game,
  Hsv,
  LabelRule,
  Point,
  ReadSlotsRequest,
  SlotRead,
  SlotsRead,
} from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import type { TimedOutWait } from "./frozen";
import { SUSHI_GRID } from "./sushi-station-constants";

const TIER_LABEL_PATH = "ui/map/world-7/sushi-station/tier-label";

/**
 * The Tier label as #208 measured it: fill V >= 185; the ones digit's last
 * fill column at centre x + 19, fill rows from centre y + 9; digits 2 px
 * apart; ones accepted at distance <= 2, tens at <= 6 when the next-best is
 * at least 5 worse. Each glyph mask cares for its fill and the dark ring
 * 4-adjacent to it, no more: a neighbour's drop bounce draws over the outer
 * corners and still leaves the label whole (#319).
 */
export const TIER_LABEL: LabelRule = {
  glyphs: Array.from({ length: 10 }, (_, value) => ({
    value,
    image: `${TIER_LABEL_PATH}/digit_${value}`,
  })),
  fillV: 185,
  anchor: { x: 19, y: 9 },
  gap: 2,
  last: { maxDistance: 2, margin: 0 },
  more: { maxDistance: 6, margin: 5 },
  maxGlyphs: 2,
};

/** The Slot corner, where the Plate (or the panel) shows. */
export const SLOT_SAMPLE: Point = { x: -17, y: -17 };

/**
 * Where bright pixels mean a sushi. 31 x 31, not #214's 41 x 41: the blue
 * Plate's border glints (V 166) fall in the outer ring and made an empty
 * Cold Slot look occupied.
 */
export const SLOT_REGION = { width: 31, height: 31, brightV: 120 } as const;

/** The 120 Slot centres, row-major, from the top-left one. */
export const slotPositions = (
  first: Point = SUSHI_GRID.FIRST_POSITION
): Point[] =>
  Array.from({ length: POSITIONS }, (_, i) => ({
    x: first.x + (i % COLUMNS) * SUSHI_GRID.X_STEP,
    y: first.y + Math.floor(i / COLUMNS) * SUSHI_GRID.Y_STEP,
  }));

/** The readSlots request for the whole Board. */
export const boardRequest = (
  positions: Point[] = slotPositions()
): ReadSlotsRequest => ({
  positions,
  label: TIER_LABEL,
  sample: SLOT_SAMPLE,
  region: SLOT_REGION,
});

/** The panel background a locked position shows (#209: no square drawn). */
const PANEL = { h: 64, s: 84, v: 70 } as const;
const PANEL_TOLERANCE = 6;

const isPanel = (hsv: Hsv): boolean =>
  Math.abs(hsv.h - PANEL.h) <= PANEL_TOLERANCE &&
  Math.abs(hsv.s - PANEL.s) <= PANEL_TOLERANCE &&
  Math.abs(hsv.v - PANEL.v) <= PANEL_TOLERANCE;

/**
 * What the screen shows at one position. The corner tells locked (the panel
 * background) from a Slot (any Plate colour, the regular Plate's dark green
 * square included); bright pixels with no label make an Unreadable Slot.
 */
export type SlotState =
  | { kind: "locked" }
  | { kind: "empty" }
  | { kind: "tier"; tier: number }
  | { kind: "unreadable" };

export const slotState = (read: SlotRead): SlotState => {
  if (read.value !== null) {
    return { kind: "tier", tier: read.value };
  }
  if (read.bright > 0) {
    return { kind: "unreadable" };
  }
  return isPanel(read.hsv) ? { kind: "locked" } : { kind: "empty" };
};

/** What the reader takes from the Save's `Sushi` document. */
export type SushiSave = {
  /** `Sushi[0]`: Tier - 1 per position, -1 empty. */
  tiers: readonly number[];
  /** `Sushi[1]`: Plate per position, -1 locked. */
  plates: readonly number[];
  /** `Sushi[2]`: upgrade levels. */
  upgrades: readonly number[];
  /** `Sushi[3]`: Fire per column. */
  fires: readonly number[];
  /** `Sushi[4]`: fuel, bucks, Cook tier (`[4]`, 1-based), Shakers, best Combo. */
  stats: readonly number[];
  /** `Sushi[5]`: per Tier, -1 never made, 0 made, 1 Perfecto. */
  discovery: readonly number[];
  /** When the main process got this Save (epoch ms). */
  receivedAt: number;
};

const numbers = (value: unknown): number[] =>
  Array.isArray(value) ? value.map((v) => Number(v)) : [];

/** The `Sushi` document of a Save, or null when it has none. */
export const sushiSaveOf = (
  snapshot: SaveSnapshot | null
): SushiSave | null => {
  if (snapshot === null) {
    return null;
  }
  const root = snapshot.save as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown>;
  let sushi: unknown = data.Sushi;
  if (typeof sushi === "string") {
    try {
      sushi = JSON.parse(sushi);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(sushi)) {
    return null;
  }
  return {
    tiers: numbers(sushi[0]),
    plates: numbers(sushi[1]),
    upgrades: numbers(sushi[2]),
    fires: numbers(sushi[3]),
    stats: numbers(sushi[4]),
    discovery: numbers(sushi[5]),
    receivedAt: snapshot.receivedAt,
  };
};

/** Owned Slots by the upgrades: `min(120, 10 + L0 + L14 + L15 + L16)`. */
export const ownedSlotCount = (upgrades: readonly number[]): number =>
  Math.min(
    POSITIONS,
    10 + [0, 14, 15, 16].reduce((sum, i) => sum + (upgrades[i] ?? 0), 0)
  );

/** A Save Tier (1-based) at a position, null for empty or locked. */
const saveTierAt = (save: SushiSave, at: number): number | null => {
  const t = save.tiers[at] ?? -1;
  return t < 0 ? null : t + 1;
};

/** Where the screen and the Save disagree; the screen wins for input. */
export type Disagreements = {
  /** Slots on screen the Save says are locked. */
  slotsNotInSave: number[];
  /** Locked on screen, a Slot in the Save. */
  slotsOnlyInSave: number[];
  /** Owned Slots on screen and by the Save's upgrades, when they differ. */
  ownedCount: { screen: number; save: number } | null;
  /** Readable Tiers that differ from a Save newer than the last action there. */
  tiers: { position: number; screen: Sushi; save: Sushi }[];
};

export type UnreadableSlot = {
  position: number;
  /** The Save's Tier there (null empty), or undefined when there is no Save. */
  saveTier?: number | null;
  /** The Board uses the Save's Tier: newer than the last action, and the read agrees. */
  labelled: boolean;
};

export type BoardReading = {
  /** For the planner: an Unreadable Slot carries the Save's Tier only when labelled. */
  board: Board;
  states: SlotState[];
  unreadable: UnreadableSlot[];
  /** Most occupied Slots unreadable: Tier Vision is off, not a misread. */
  tierVisionOff: boolean;
  /** Null without a Save. */
  disagreements: Disagreements | null;
};

/**
 * Whether the read agrees with a Tier the Save gives an Unreadable Slot: a
 * real Tier whose ones digit is the glyph the read found nearest.
 */
const readAgrees = (read: SlotRead, tier: number): boolean =>
  tier >= 1 && tier <= TOP_TIER && tier % 10 === read.nearest;

/**
 * Turns one read into a Board with the Save beside it. `lastActionAt` gives
 * when the Script last acted on a position (epoch ms), undefined if never.
 * A Save labels an Unreadable Slot only when it arrived a cloud-write
 * interval after the last action there: one that arrived sooner may have been
 * written before the action.
 */
export const boardFromRead = (
  read: SlotsRead,
  save: SushiSave | null,
  lastActionAt: (position: number) => number | undefined = () => undefined
): BoardReading => {
  const states = read.slots.map(slotState);
  const saveIsNewer = (at: number): boolean => {
    const acted = lastActionAt(at);
    return (
      save !== null &&
      (acted === undefined || save.receivedAt > acted + CLOUD_WRITE_INTERVAL_MS)
    );
  };

  const unreadable: UnreadableSlot[] = [];
  const positions = states.map((state, at): Position => {
    if (state.kind === "locked") {
      return { kind: "locked" };
    }
    const plate = Math.max(0, save?.plates[at] ?? 0);
    if (state.kind !== "unreadable") {
      return {
        kind: "slot",
        plate,
        sushi: state.kind === "tier" ? state.tier : null,
      };
    }
    const saveTier = save === null ? undefined : saveTierAt(save, at);
    const labelled =
      typeof saveTier === "number" &&
      saveIsNewer(at) &&
      readAgrees(read.slots[at]!, saveTier);
    unreadable.push({
      position: at,
      ...(save === null ? {} : { saveTier }),
      labelled,
    });
    return {
      kind: "slot",
      plate,
      sushi: labelled ? (saveTier as number) : "unreadable",
    };
  });

  const occupied = states.filter(
    (s) => s.kind === "tier" || s.kind === "unreadable"
  ).length;
  const tierVisionOff = occupied > 0 && unreadable.length * 2 > occupied;

  let disagreements: Disagreements | null = null;
  if (save !== null) {
    const slotsNotInSave: number[] = [];
    const slotsOnlyInSave: number[] = [];
    const tiers: Disagreements["tiers"] = [];
    states.forEach((state, at) => {
      const saveOwns = (save.plates[at] ?? -1) >= 0;
      if (state.kind === "locked" && saveOwns) {
        slotsOnlyInSave.push(at);
      } else if (state.kind !== "locked" && !saveOwns) {
        slotsNotInSave.push(at);
      }
      if (
        (state.kind === "tier" || state.kind === "empty") &&
        saveOwns &&
        saveIsNewer(at)
      ) {
        const screen = state.kind === "tier" ? state.tier : null;
        const saved = saveTierAt(save, at);
        if (screen !== saved) {
          tiers.push({ position: at, screen, save: saved });
        }
      }
    });
    const screenOwned = states.filter((s) => s.kind !== "locked").length;
    const saveOwned = ownedSlotCount(save.upgrades);
    disagreements = {
      slotsNotInSave,
      slotsOnlyInSave,
      ownedCount:
        screenOwned === saveOwned
          ? null
          : { screen: screenOwned, save: saveOwned },
      tiers,
    };
  }

  return {
    board: {
      positions,
      fires: Array.from({ length: COLUMNS }, (_, i) => save?.fires[i] ?? 0),
    },
    states,
    unreadable,
    tierVisionOff,
    disagreements,
  };
};

/** True when nothing disagrees. */
export const agrees = (d: Disagreements): boolean =>
  d.slotsNotInSave.length === 0 &&
  d.slotsOnlyInSave.length === 0 &&
  d.ownedCount === null &&
  d.tiers.length === 0;

const tierText = (s: Sushi): string =>
  s === null ? "empty" : s === "unreadable" ? "?" : `T${s}`;

/** One log line naming every disagreement. */
export const describeDisagreements = (d: Disagreements): string => {
  const parts: string[] = [];
  if (d.slotsNotInSave.length > 0) {
    parts.push(
      `Slots the Save has locked: ${d.slotsNotInSave.map(slotName).join(" ")}`
    );
  }
  if (d.slotsOnlyInSave.length > 0) {
    parts.push(
      `locked positions the Save owns: ${d.slotsOnlyInSave.map(slotName).join(" ")}`
    );
  }
  if (d.ownedCount !== null) {
    parts.push(
      `owned ${d.ownedCount.screen} on screen, ${d.ownedCount.save} by upgrades`
    );
  }
  if (d.tiers.length > 0) {
    parts.push(
      `Tiers ${d.tiers
        .map(
          (t) =>
            `${slotName(t.position)} ${tierText(t.screen)}/${tierText(t.save)}`
        )
        .join(" ")} (screen/Save)`
    );
  }
  return parts.join("; ");
};

/**
 * One key per disagreement, so the Board reader logs the line only when one
 * appears that it has not logged this Run (#244 live pass 9): while the Save
 * trails the screen, every Cook made the Save stale at one more Slot and
 * changed the line, which logged the whole Board on every Cook read.
 */
export const disagreementKeys = (d: Disagreements): string[] => [
  ...d.slotsNotInSave.map((at) => `unlocked ${at}`),
  ...d.slotsOnlyInSave.map((at) => `locked ${at}`),
  ...(d.ownedCount === null
    ? []
    : [`owned ${d.ownedCount.screen}/${d.ownedCount.save}`]),
  ...d.tiers.map(
    (t) => `tier ${t.position} ${tierText(t.screen)}/${tierText(t.save)}`
  ),
];

/**
 * How long after the Script acts on a Slot the game may still be animating
 * it (#259): a drop draws the drag's sushi scaled up, its Tier label ~3 px
 * off its anchor, and a click right after dims them below the label's fill
 * V. Measured on live park Frames: the label reads again 150-300 ms after
 * the drag.
 */
export const DROP_ANIMATION_MS = 600;
/**
 * The positions next to `at` (diagonals included) whose Tier labels a sushi
 * drawn scaled up at `at` can cover: #244 live pass 2 kept a Frame where the
 * sushi a Cook had just put on r2c10 hid r2c9's label.
 */
const nextTo = (at: number): number[] => {
  const row = Math.floor(at / COLUMNS);
  const column = at % COLUMNS;
  const near: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const c = column + dc;
      if ((dr !== 0 || dc !== 0) && c >= 0 && c < COLUMNS && row + dr >= 0) {
        near.push((row + dr) * COLUMNS + c);
      }
    }
  }
  return near;
};
/** Waits for animating Slots in one read at most; a guard. */
const DROP_WAITS = 4;

/** An Unreadable Slot as the Run summary lists it, with its saved Frame. */
export type UnreadableEntry = UnreadableSlot & { frame?: string };

/**
 * How long a Save may lag behind a Slot move the screen confirmed (one
 * cloud-write interval): a Save received later that still disagrees wins.
 */
export const SLOT_OVERLAY_MS = CLOUD_WRITE_INTERVAL_MS;

/**
 * At most this many Kept Frames of one kind (`unreadable`, `owned-slots`,
 * `wind-chain`) in one folder. The folder is the Queue item's, so the cap holds across its
 * Cycles (#319).
 */
export const KEPT_FRAMES_MAX = 50;

/**
 * The path for the next Kept Frame of `kind` in `dir`: numbered after the
 * highest one already there, so a later Cycle (a new reader) never writes
 * over an earlier Cycle's Frame (#319). Null once the folder holds the cap.
 */
export const nextKeptFrame = (dir: string, kind: string): string | null => {
  const prefix = `${kind}-`;
  let next = 0;
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    // No folder yet: the first Frame is 000.
  }
  for (const file of names) {
    const digits = file.startsWith(prefix)
      ? file.slice(prefix.length, -".png".length)
      : "";
    if (file.endsWith(".png") && /^\d+$/.test(digits)) {
      next = Math.max(next, Number(digits) + 1);
    }
  }
  return next >= KEPT_FRAMES_MAX
    ? null
    : join(dir, `${kind}-${String(next).padStart(3, "0")}.png`);
};

export type BoardReaderOptions = {
  game: Game;
  save: RunSave;
  log: (level: "info" | "warn", message: string) => void;
  /** Where Frames with Unreadable Slots are kept (the Queue item's folder, shared by its Cycles); none kept without it. */
  frameDir?: string;
  now?: () => number;
  /**
   * Judges a wait that timed out (Frozen Frames, #243): answers the read to
   * go on with, or throws to end the Run. Without it the read is kept.
   */
  onTimedOut?: (wait: TimedOutWait) => Promise<SlotsRead>;
  /**
   * Hears each Board this reader reads, as it is read (#293): the Cook Script's fuel
   * clock takes the generation of the Board on screen from then on.
   */
  onBoard?: (board: Board) => void;
  /**
   * Asked before a read that may not be of the Board is used (#314): most
   * sushi unlabelled, or more owned Slots on screen than the Save gives.
   * Throws to end the Run when the screen is not the Board (the Cook Script reads the
   * station's tabs); returns to go on with the read.
   */
  checkScreen?: (reading: BoardReading) => Promise<void>;
};

/**
 * A read that may show another screen than the Board (#314 live: the
 * UPGRADE tab read as 120 owned Slots, every one `?`).
 */
export const mayNotBeBoard = (reading: BoardReading): boolean => {
  const owned = reading.disagreements?.ownedCount;
  return (
    reading.tierVisionOff ||
    (owned !== null && owned !== undefined && owned.screen > owned.save)
  );
};

export type ReadBoardOptions = {
  /** Wait for a watched position to change from the previous reading. */
  until?: {
    previous: SlotsRead;
    watch: number[];
    timeoutMs: number;
    /** The wait is right to run out, so that is no sign of Frozen Frames. */
    mayRunOut?: boolean;
  };
};

export type BoardRead = BoardReading & {
  read: SlotsRead;
  /** The Frame kept for this read's Unreadable Slots. */
  frame?: string;
};

/**
 * A Run's Board reader: reads the Board, labels Unreadable Slots from the
 * Save, keeps their Frame, logs Save disagreements once per change, and
 * collects the Unreadable Slots for the Run summary.
 */
export const createBoardReader = (options: BoardReaderOptions) => {
  const now = options.now ?? Date.now;
  const lastAction = new Map<number, number>();
  const summary = new Map<number, UnreadableEntry>();
  /** Each disagreement logged this Run (`disagreementKeys`). */
  const disagreementsLogged = new Set<string>();
  let lastUnreadable = "";
  /** Kinds whose cap this reader has logged. */
  const capped = new Set<string>();
  /** The next Kept Frame of `kind`, or null (no folder, or the cap, logged once). */
  const keptFrame = (kind: string): string | null => {
    if (options.frameDir === undefined) {
      return null;
    }
    const frame = nextKeptFrame(options.frameDir, kind);
    if (frame === null && !capped.has(kind)) {
      capped.add(kind);
      options.log(
        "info",
        `sushi board: ${KEPT_FRAMES_MAX} Kept Frames of ${kind} in this folder already; no more are kept`
      );
    }
    return frame;
  };
  /** The Board of the latest read this Run (#277). */
  let latest: Board | null = null;
  /** Plates of Slot moves the screen confirmed (-1 locked), until a Save shows them. */
  const plates = new Map<number, { plate: number; at: number }>();

  /** The Save with the confirmed Slot moves laid over its Plates. */
  const withMoves = (save: SushiSave | null): SushiSave | null => {
    if (save === null || plates.size === 0) {
      return save;
    }
    const laid = [...save.plates];
    for (const [at, move] of plates) {
      const saved = save.plates[at] ?? -1;
      if (saved === move.plate) {
        plates.delete(at);
      } else if (save.receivedAt > move.at + SLOT_OVERLAY_MS) {
        plates.delete(at);
        options.log(
          "warn",
          `sushi board: the Save wins at ${slotName(at)} - received over ${SLOT_OVERLAY_MS / 60_000} min after a Slot move there and still without it`
        );
      } else {
        laid[at] = move.plate;
      }
    }
    return { ...save, plates: laid };
  };

  const read = async (
    readOptions: ReadBoardOptions = {}
  ): Promise<BoardRead> => {
    const request = boardRequest();
    const until = readOptions.until;
    const waitRequest: ReadSlotsRequest =
      until === undefined
        ? request
        : {
            ...request,
            until: {
              previous: until.previous.slots,
              watch: until.watch,
              timeoutMs: until.timeoutMs,
            },
          };
    let result = await options.game.readSlots(waitRequest);
    if (
      until !== undefined &&
      result.timedOut &&
      until.mayRunOut !== true &&
      options.onTimedOut !== undefined
    ) {
      const acted = until.watch
        .map((at) => lastAction.get(at))
        .filter((at): at is number => at !== undefined);
      result = await options.onTimedOut({
        previous: until.previous,
        result,
        watch: until.watch,
        actedAt: acted.length === 0 ? undefined : Math.max(...acted),
        retry: () => options.game.readSlots(waitRequest),
      });
    }
    // A Slot the Script just acted on, or one next to it, that shows a sushi
    // but no label is the game's drop animation (#259), not an Unreadable
    // Slot: wait for its label, up to the end of the animation. Past it, it
    // is Unreadable.
    const actedNear = (at: number): number | undefined => {
      const times = [at, ...nextTo(at)]
        .map((p) => lastAction.get(p))
        .filter((p): p is number => p !== undefined);
      return times.length === 0 ? undefined : Math.max(...times);
    };
    for (let wait = 0; wait < DROP_WAITS; wait++) {
      const t = now();
      const animating = result.slots.flatMap((slot, at) => {
        const acted = actedNear(at);
        return acted !== undefined &&
          t - acted < DROP_ANIMATION_MS &&
          slotState(slot).kind === "unreadable"
          ? [{ at, left: acted + DROP_ANIMATION_MS - t }]
          : [];
      });
      if (animating.length === 0) {
        break;
      }
      const settled = await options.game.readSlots({
        ...request,
        until: {
          previous: result.slots,
          watch: animating.map((a) => a.at),
          timeoutMs: Math.max(...animating.map((a) => a.left)),
        },
      });
      result = settled;
      if (settled.timedOut) {
        break;
      }
    }
    const save = withMoves(sushiSaveOf(options.save.latest()));
    let reading = boardFromRead(result, save, (at) => lastAction.get(at));

    if (reading.disagreements !== null && !agrees(reading.disagreements)) {
      const keys = disagreementKeys(reading.disagreements);
      if (keys.some((k) => !disagreementsLogged.has(k))) {
        for (const k of keys) {
          disagreementsLogged.add(k);
        }
        // A disagreement on the owned count keeps its Frame (#314): the
        // screen may not be the Board at all.
        const ownedFrame =
          reading.disagreements.ownedCount !== null
            ? keptFrame("owned-slots")
            : null;
        if (ownedFrame !== null) {
          await options.game.readSlots(request, { saveFrameTo: ownedFrame });
        }
        options.log(
          "warn",
          `sushi board: screen and Save disagree - ${describeDisagreements(reading.disagreements)}${ownedFrame ? ` - frame ${ownedFrame}` : ""}`
        );
      }
    }
    if (options.checkScreen !== undefined && mayNotBeBoard(reading)) {
      await options.checkScreen(reading);
    }

    let frame: string | undefined;
    const keyOf = (r: BoardReading): string =>
      r.tierVisionOff
        ? ""
        : r.unreadable
            .map((u) => `${u.position}:${u.saveTier}:${u.labelled}`)
            .join(" ");
    let unreadableKey = keyOf(reading);
    // Logged, and its Frame kept, once per change of the Unreadable Slots.
    const unreadableFrame =
      unreadableKey !== "" && unreadableKey !== lastUnreadable
        ? keptFrame("unreadable")
        : null;
    if (unreadableFrame !== null) {
      // Read again keeping the Frame, so the fixture holds what was read.
      frame = unreadableFrame;
      result = await options.game.readSlots(request, { saveFrameTo: frame });
      reading = boardFromRead(result, save, (at) => lastAction.get(at));
      unreadableKey = keyOf(reading);
      if (unreadableKey === "") {
        // Gone on the second read (an animation that ended): nothing to keep.
        rmSync(frame, { force: true });
        frame = undefined;
      }
    }
    if (unreadableKey !== "" && unreadableKey !== lastUnreadable) {
      for (const slot of reading.unreadable) {
        summary.set(slot.position, { ...slot, ...(frame ? { frame } : {}) });
      }
      options.log(
        "warn",
        `sushi board: Unreadable Slots ${reading.unreadable
          .map(
            (u) =>
              `${slotName(u.position)} (Save ${u.saveTier === undefined ? "none" : tierText(u.saveTier)}${u.labelled ? ", labelled" : ", not touched"})`
          )
          .join(" ")}${frame ? ` - frame ${frame}` : ""}`
      );
    }
    lastUnreadable = unreadableKey;

    latest = reading.board;
    options.onBoard?.(latest);
    return { ...reading, read: result, ...(frame ? { frame } : {}) };
  };

  return {
    read,
    /** Notes that the Script just acted on these positions (a drag, a Cook). */
    acted: (positions: readonly number[]): void => {
      const at = now();
      for (const p of positions) {
        lastAction.set(p, at);
      }
    },
    /**
     * Notes Slot moves the screen confirmed: the Plate now at each position
     * (-1 locked). The Board takes them over the Save's Plates until a Save
     * shows them, or one received `SLOT_OVERLAY_MS` later still does not.
     */
    slotsMoved: (moved: ReadonlyMap<number, number>): void => {
      const at = now();
      for (const [position, plate] of moved) {
        plates.set(position, { plate, at });
      }
    },
    /** The Board the latest read this Run found, null before the first (#277). */
    lastBoard: (): Board | null => latest,
    /** Every Unreadable Slot this Run met, for its summary. */
    unreadableSlots: (): UnreadableEntry[] => [...summary.values()],
    /**
     * Reads the Board once more and keeps that Frame as `<name>-NNN.png` in
     * the Queue item's folder (#265: a Wind chain that differs from its
     * Prediction). Null without a folder, or once the folder holds
     * `KEPT_FRAMES_MAX` of that name.
     */
    keepFrame: async (
      name: string
    ): Promise<{ frame: string; board: Board } | null> => {
      const frame = keptFrame(name);
      if (frame === null) {
        return null;
      }
      const result = await options.game.readSlots(boardRequest(), {
        saveFrameTo: frame,
      });
      const save = withMoves(sushiSaveOf(options.save.latest()));
      latest = boardFromRead(result, save, (at) => lastAction.get(at)).board;
      options.onBoard?.(latest);
      return { frame, board: latest };
    },
  };
};

export type BoardReader = ReturnType<typeof createBoardReader>;
