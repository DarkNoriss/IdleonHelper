// The `buildings` mode (#514): finishes every Full Building, pays the Unpaid
// levels of the plan whose salts are there, and fills the Build slots by the
// Building order. What goes where is `planBuildings`'s to say.
//
// The screen is the truth, a Save can be minutes old: marks, levels and Build
// slots are read first, and the plan is made from the Save with those in it.
// Salts are gone for good, and one button finishes, puts in, takes out and
// pays by the Building's state. So it is read before every click, and has to
// show what the click is meant for.

import { parseConstructionSave } from "../../../../parsers/construction-save";
import {
  BUILDINGS,
  type BuildingsPlan,
  highestLevels,
  nextLevelNeed,
  type PlannedBuildSlot,
  planBuildings,
  saltPrice,
} from "../../../../shared/construction/buildings";
import {
  constructionCogs,
  layCogs,
} from "../../../../shared/construction/rules";
import { errorMessage } from "../../../../shared/error-message";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { BuildingLevel } from "../../../../types/scripts";
import type { RunSave } from "../../../save/run-save";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import {
  BARS_BUTTON,
  buildingPoint,
  type BuildingMark,
  type BuildingPanel,
  buildSlotPoint,
  type BuildSlotSeen,
  type PanelButton,
  panelButton,
  readBars,
  readBuildSlots,
  readMarks,
  readPanel,
  readSelected,
} from "./construction-screen";
import {
  closeConstruction,
  openConstruction,
  openTab,
  reachOrStop,
  type ScreenDeps,
} from "./way-in";

export type BuildingsDeps = ScreenDeps & { save: RunSave };

const COST_CRUNCHER = 5;
/** The Yellow Jellyfish is drawn in it while no Building is. */
const JELLYFISH_SLOT = 7;
const POLL_MS = 50;
/** What a click has shown the first part of is all there soon after. */
const SHOWS_MS = 1500;
/** A second click on UPGRADE goes out only when the panel still reads the old
 *  level with its salts there. */
const PAY_CLICKS = 2;
const FINISH_PASSES = 3;

const nameOf = (building: number): string => BUILDINGS[building]!.name;
const levelText = ({ building, level }: BuildingLevel): string =>
  `${nameOf(building)} to ${level}`;

/** Why it is no list of levels to pay; null when it may be one. */
const listProblem = (list: unknown): string | null => {
  if (!Array.isArray(list)) {
    return "it is no list";
  }
  const seen = new Set<unknown>();
  for (const { building, level } of list as BuildingLevel[]) {
    if (BUILDINGS[building] === undefined || seen.has(building)) {
      return `${building} is no Building, or is on it twice`;
    }
    if (!Number.isInteger(level) || level < 1) {
      return `${nameOf(building)} has no level ${level}`;
    }
    seen.add(building);
  }
  return null;
};

type Paid = BuildingLevel & { salt: number; price: number };

const paidText = (paid: Paid): string =>
  `${levelText(paid)} (${paid.price} of salt ${paid.salt})`;

const panelText = ({ level, button }: BuildingPanel): string =>
  `level ${level}, ${button}`;

/** What the Run did, for its last line. */
type Done = {
  finished: number[];
  paid: Paid[];
  takenOut: number[];
  putIn: { building: number; slot: number }[];
};

const doneText = ({ finished, paid, takenOut, putIn }: Done): string =>
  [
    finished.length > 0 && `finished ${finished.map(nameOf).join(", ")}`,
    paid.length > 0 && `paid ${paid.map(paidText).join(", ")}`,
    takenOut.length > 0 && `took out ${takenOut.map(nameOf).join(", ")}`,
    putIn.length > 0 &&
      `put in ${putIn.map(({ building, slot }) => `${nameOf(building)} (Build slot ${slot + 1})`).join(", ")}`,
  ]
    .filter((part) => part !== false)
    .join("; ");

export const runBuildings = async (
  deps: BuildingsDeps,
  list?: readonly BuildingLevel[]
): Promise<void> => {
  const { log, save } = deps;
  const problem = list === undefined ? null : listProblem(list);
  if (problem !== null) {
    throw new Error(
      `nothing done: the levels to pay are not valid, ${problem}`
    );
  }
  const snapshot = save.latest();
  const saved = snapshot === null ? null : parseConstructionSave(snapshot.save);
  if (saved === null) {
    log(
      "warn",
      snapshot === null
        ? "nothing done: no Save yet, sign in to sync one"
        : "nothing done: the Save holds no Construction"
    );
    return;
  }

  await openConstruction(deps);
  try {
    await onBuildingsTab(deps, saved, list);
  } catch (error) {
    if (!(error instanceof OperationCancelledError)) {
      log("error", `${errorMessage(error)}. Close Construction`);
      await closeConstruction(deps).catch((failed: unknown) =>
        log("warn", errorMessage(failed))
      );
    }
    throw error;
  }
  await closeConstruction(deps);
};

const onBuildingsTab = async (
  deps: BuildingsDeps,
  saved: ConstructionSave,
  list: readonly BuildingLevel[] | undefined
): Promise<void> => {
  const { game, log, wait, now } = deps;
  /** The Save, with what the screen says and the Run does put into it. */
  const account = structuredClone(saved);
  const { buildRate } = layCogs(constructionCogs(saved)).rates();
  const done: Done = { finished: [], paid: [], takenOut: [], putIn: [] };

  /** Reads until it is what it should be, or its time is over: the last read. */
  const until = async <T>(
    read: () => Promise<T>,
    isDone: (read: T) => boolean
  ): Promise<T> => {
    for (const end = now() + SHOWS_MS; ;) {
      const isLast = now() >= end;
      const seen = await read();
      if (isLast || isDone(seen)) {
        return seen;
      }
      await wait(POLL_MS);
    }
  };

  // ── Panels ───────────────────────────────────────────────────────────────

  const closePanel = async (): Promise<void> => {
    const selected = await readSelected(game);
    if (selected !== "none") {
      await reachOrStop(deps, "close the panel of a Building", {
        read: () => readSelected(game),
        isThere: (state) => state === "none",
        click: buildingPoint(typeof selected === "number" ? selected : 0),
      });
    }
  };

  /** Reads the open panel; the step ends when it does not say all of it. */
  const panelOf = async (building: number): Promise<BuildingPanel> => {
    const panel = await until(
      () => readPanel(game, building),
      (read) => read !== null
    );
    if (panel === null) {
      throw new Error(
        `open ${nameOf(building)}: its panel does not read, by its name, level and button`
      );
    }
    return panel;
  };

  const openPanel = async (building: number): Promise<BuildingPanel> => {
    if ((await readSelected(game)) !== building) {
      await closePanel();
      await reachOrStop(deps, `open ${nameOf(building)}`, {
        read: () => readSelected(game),
        isThere: (state) => state === building,
        click: buildingPoint(building),
      });
    }
    return panelOf(building);
  };

  /** Clicks the button of the open panel, as long as the panel still says what
   *  the click is for, until it says `isThere`. */
  const press = (
    step: string,
    building: number,
    from: BuildingPanel,
    isThere: (panel: BuildingPanel) => boolean,
    maxClicks?: number
  ): Promise<void> => {
    let last: BuildingPanel | null = null;
    return reachOrStop(deps, step, {
      read: async () => {
        last = await readPanel(game, building);
        return last === null ? null : panelText(last);
      },
      isThere: () => last !== null && isThere(last),
      from: panelText(from),
      click: panelButton(building),
      maxClicks,
    });
  };

  // ── What the screen shows ────────────────────────────────────────────────

  const setBuilding = (
    building: number,
    { level, unpaid }: { level: number; unpaid: boolean }
  ): void => {
    const one = account.buildings[building]!;
    const isSame = one.level === level && one.unpaid === false && !unpaid;
    one.progress = isSame ? one.progress : 0;
    one.level = level;
    one.unpaid = unpaid;
  };

  /** The Save's Fulls: only for a Building without a mark, at level 0. */
  const fullInSave = new Set(planBuildings(saved, { buildRate }).finish);

  const isFull = (building: number, mark: BuildingMark | null): boolean =>
    mark === "full" || (mark === null && fullInSave.has(building));

  /** Corrects a Building the Save has otherwise than its mark. */
  const matchMark = async (
    building: number,
    mark: BuildingMark | null
  ): Promise<void> => {
    const one = account.buildings[building]!;
    const { level } = one;
    if (mark === null && (level === 0 || level === null)) {
      return;
    }
    if (mark === null) {
      throw new Error(
        `read the marks: none reads over ${nameOf(building)}, which has level ${level}`
      );
    }
    const unpaid = mark === "payable" || mark === "short";
    const isBehind =
      level === 0 ||
      (mark === "highest" &&
        level !== null &&
        level < highestLevels(saved)[building]!.atLeast);
    if (
      level === null ||
      isBehind ||
      one.unpaid !== unpaid ||
      mark === "payable"
    ) {
      const panel = await openPanel(building);
      if (panel.level !== level && level !== null) {
        log(
          "info",
          `${nameOf(building)} is at level ${panel.level}, the last Save has ${level}`
        );
      }
      setBuilding(building, { level: panel.level, unpaid });
    }
    // The mark says that it is not Full.
    const need = nextLevelNeed(building, one.level!);
    if (!unpaid && (one.progress ?? 0) >= need) {
      one.progress = need * 0.999;
    }
  };

  /** The marks, once every Building with a level has one. */
  const marksNow = (): Promise<(BuildingMark | null)[]> =>
    until(
      () => readMarks(game),
      (marks) =>
        marks.every(
          (mark, building) =>
            mark !== null || !((account.buildings[building]!.level ?? 0) > 0)
        )
    );

  const buildSlots = async (): Promise<(BuildSlotSeen | null)[]> => {
    const slots = await readBuildSlots(game);
    if (slots.every((slot) => slot === null)) {
      throw new Error("read the Build slots: none of them reads");
    }
    return slots;
  };

  /** Which Building lies in a Build slot: a click on it selects that one. */
  const readBuildSlot = async (
    slot: number,
    seen: BuildSlotSeen | null
  ): Promise<number | "empty" | null> => {
    if (seen === null) {
      return null;
    }
    const isJellyfish =
      slot === JELLYFISH_SLOT &&
      saved.bonuses.yellowJellyfish !== 0 &&
      typeof saved.buildSlots[slot] !== "number";
    if (!seen.taken || isJellyfish) {
      return "empty";
    }
    await closePanel();
    let selected: number | "none" | null = null;
    await reachOrStop(deps, `see what is in Build slot ${slot + 1}`, {
      read: async () => {
        selected = await readSelected(game);
        return selected;
      },
      isThere: (state) => typeof state === "number",
      click: buildSlotPoint(slot),
    });
    const building = selected as unknown as number;
    const { level } = await panelOf(building);
    setBuilding(building, { level, unpaid: false });
    // Closed at once: a second click on the Build slot would take it out.
    await closePanel();
    return building;
  };

  // ── The steps ────────────────────────────────────────────────────────────

  const finish = async (building: number): Promise<void> => {
    const before = await openPanel(building);
    const { level, button } = before;
    if (button !== "build") {
      log("info", `${nameOf(building)} is not Full any more`);
      fullInSave.delete(building);
      return;
    }
    await press(
      `finish level ${level + 1} of ${nameOf(building)}`,
      building,
      before,
      (panel) =>
        panel.level === level &&
        (panel.button === "upgrade" || panel.button === "short")
    );
    setBuilding(building, { level, unpaid: true });
    fullInSave.delete(building);
    done.finished.push(building);
    log("info", `finished level ${level + 1} of ${nameOf(building)}`);
  };

  const priceNow = ({ building, level }: BuildingLevel): Paid => ({
    building,
    level,
    salt: BUILDINGS[building]!.salt,
    price: saltPrice(
      building,
      level - 1,
      account.buildings[COST_CRUNCHER]!.level ?? 0
    ),
  });

  const pay = async (step: BuildingLevel): Promise<void> => {
    const { building, level } = step;
    const panel = await openPanel(building);
    const paid = priceNow(step);
    if (panel.level >= level) {
      log("info", `${levelText(step)} is paid already`);
      return;
    }
    if (panel.level !== level - 1) {
      log(
        "warn",
        `not paid: ${nameOf(building)} is at level ${panel.level}, so ${level} is not its next`
      );
      return;
    }
    if (panel.button === "short") {
      log("info", `not paid: the salts for ${paidText(paid)} are not there`);
      return;
    }
    if (panel.button !== "upgrade") {
      log("info", `not paid: ${levelText(step)} is not built yet`);
      return;
    }
    try {
      await press(
        `pay ${paidText(paid)}`,
        building,
        panel,
        (after) => after.level === level,
        PAY_CLICKS
      );
    } catch (error) {
      log("warn", `whether ${paidText(paid)} was paid is not certain`);
      throw error;
    }
    setBuilding(building, { level, unpaid: false });
    const there = account.salts[paid.salt - 1];
    if (typeof there === "number") {
      account.salts[paid.salt - 1] = Math.max(0, there - paid.price);
    }
    done.paid.push(paid);
    log("info", `paid ${paidText(paid)}`);
  };

  /** Pays the plan's levels, and tells of the others that could be paid. */
  const payAll = async (
    plan: BuildingsPlan,
    marks: readonly (BuildingMark | null)[]
  ): Promise<void> => {
    const steps =
      list ??
      plan.pay.map(({ building }) => ({
        building,
        level: account.buildings[building]!.level! + 1,
      }));
    const others = marks.flatMap((mark, building) =>
      mark === "payable" && !steps.some((step) => step.building === building)
        ? [nameOf(building)]
        : []
    );
    if (others.length > 0) {
      log(
        "info",
        `not paid, as it was not planned: the next level of ${others.join(", ")}`
      );
    }
    if (steps.length > 0) {
      log("info", `to pay: ${steps.map(priceNow).map(paidText).join(", ")}`);
    }
    for (const step of steps) {
      await pay(step);
    }
  };

  /** The Build slots as the plan wants them, with the levels as they are now:
   *  one still Unpaid takes no Build slot, also when its salts are there. */
  const planSlots = (trimmedSlots: number): PlannedBuildSlot[] => {
    const now = structuredClone(account);
    for (;;) {
      const { pay: unpaid, slots } = planBuildings(now, {
        buildRate,
        trimmedSlots,
      });
      if (unpaid.length === 0) {
        return slots;
      }
      for (const { building } of unpaid) {
        now.buildings[building]!.unpaid = null;
      }
    }
  };

  const expectSlot = async (
    step: string,
    slot: number,
    taken: boolean
  ): Promise<void> => {
    const slots = await until(
      () => readBuildSlots(game),
      (seen) => seen[slot]?.taken === taken
    );
    if (slots[slot]?.taken !== taken) {
      throw new Error(
        `${step}: Build slot ${slot + 1} is ${taken ? "still empty" : "not empty"}`
      );
    }
  };

  const useSlot = async (
    building: number,
    slot: number,
    to: "in" | "out"
  ): Promise<void> => {
    const step =
      to === "in"
        ? `put ${nameOf(building)} into Build slot ${slot + 1}`
        : `take ${nameOf(building)} out of Build slot ${slot + 1}`;
    const [before, after]: PanelButton[] =
      to === "in" ? ["build", "stop"] : ["stop", "build"];
    if (to === "in") {
      // The game takes the first empty one.
      const first = (await readBuildSlots(game)).findIndex(
        (one) => one !== null && !one.taken
      );
      if (first !== slot) {
        throw new Error(
          `${step}: the first empty Build slot is ${first === -1 ? "none" : first + 1}`
        );
      }
    }
    const panel = await openPanel(building);
    const { button } = panel;
    if (button !== before) {
      throw new Error(`${step}: its button reads "${button}"`);
    }
    await press(step, building, panel, (seen) => seen.button === after);
    await expectSlot(step, slot, to === "in");
    log("info", step);
  };

  const fillSlots = async (slots: PlannedBuildSlot[]): Promise<void> => {
    const changes = slots.filter(
      ({ now: is, wanted }) =>
        wanted !== null &&
        is !== null &&
        (is === "empty" ? "empty" : is.building) !==
          (wanted === "empty" ? "empty" : wanted.building)
    );
    for (const { slot, now: is } of changes) {
      if (is !== null && is !== "empty") {
        await useSlot(is.building, slot, "out");
        done.takenOut.push(is.building);
      }
    }
    for (const { slot, wanted } of changes) {
      if (wanted !== null && wanted !== "empty") {
        await useSlot(wanted.building, slot, "in");
        done.putIn.push({ building: wanted.building, slot });
      }
    }
  };

  // ── The job ──────────────────────────────────────────────────────────────

  /** Why there was nothing to do, for a Run that did nothing. */
  const work = async (): Promise<string> => {
    await openTab(deps, "buildings");
    await reachOrStop(deps, "show the progress bars", {
      read: () => readBars(game),
      isThere: (bars) => bars === "on",
      click: BARS_BUTTON,
    });
    await closePanel();

    let marks = await marksNow();
    if (marks.every((mark) => mark === null)) {
      throw new Error("read the marks: none reads over any Building");
    }
    if (marks.every((mark) => mark === "highest")) {
      return "every Building is at its highest level";
    }
    // Another one may fill up meanwhile.
    for (let pass = 0; pass < FINISH_PASSES; pass++) {
      const full = marks.flatMap((mark, building) =>
        isFull(building, mark) ? [building] : []
      );
      if (full.length === 0) {
        break;
      }
      for (const building of full) {
        await finish(building);
      }
      await closePanel();
      marks = await marksNow();
    }
    for (const [building, mark] of marks.entries()) {
      await matchMark(building, mark);
    }

    await closePanel();
    const slots = await buildSlots();
    const trimmedSlots = slots.filter((slot) => slot?.trimmed).length;
    log("info", `Trimmed slots on the screen: ${trimmedSlots}`);
    for (const [slot, seen] of slots.entries()) {
      account.buildSlots[slot] = await readBuildSlot(slot, seen);
    }

    const plan = planBuildings(account, { buildRate, trimmedSlots });
    await payAll(plan, marks);
    await fillSlots(planSlots(trimmedSlots));

    for (const { salt, needed, there } of plan.missingSalts) {
      log(
        "info",
        `Unpaid levels need ${needed} of salt ${salt}, ${there === null ? "how many are there is not known" : `${there} are there`}`
      );
    }
    return "no Building is Full, no planned level can be paid, and the Build slots are as planned";
  };

  let nothing: string | null = null;
  try {
    nothing = await work();
  } finally {
    const said = doneText(done);
    if (said !== "") {
      log("info", said);
    } else if (nothing !== null) {
      log("info", `nothing to do: ${nothing}`);
    }
  }
};
