// The `buildings` mode (#514): finishes every Full Building, pays the Unpaid
// levels of the plan whose salts are there, and fills the Build slots by the
// Building order. What goes where is `planBuildings`'s to say.
//
// The screen is the truth, a Save can be minutes old: marks, levels and Build
// slots are read first, and the plan is made from the Save with those in it.
// Salts are gone for good, and one button finishes, puts in, takes out and
// pays by the Building's state. So it is read before every click, and has to
// show what the click is meant for.
//
// A Full Building gives one level and no more, and holds its Build slot. So
// while one of the plan's fills within a minute, the Run waits for it,
// finishes and pays its level and goes on; the Build slots are laid for good
// after that.

import {
  BUILDINGS,
  type BuildingsPlan,
  highestLevels,
  nextLevelNeed,
  type PlannedBuildSlot,
  planBuildings,
  quickInSlots,
  ROUNDS,
  saltPrice,
} from "../../../../shared/construction/buildings";
import {
  constructionCogs,
  layCogs,
} from "../../../../shared/construction/rules";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { BuildingLevel } from "../../../../types/scripts";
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
  readPrice,
  readSelected,
} from "./construction-screen";
import {
  inConstruction,
  type ModeDeps,
  openTab,
  reachOrStop,
  savedConstruction,
} from "./way-in";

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
/** No round begins after this long, however many are left. */
const ROUNDS_MS = 5 * 60_000;
/** The game builds once a second or so, and a stall comes on top. */
const FILLS_LATE_MS = 5000;
/** By then its panel says whether one at level 0 is Full: it has no mark. */
const PANEL_SAYS_MS = 1500;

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

/** "Undead Shrine x9, Pantheon Shrine". */
const finishedText = (finished: readonly number[]): string =>
  [...new Set(finished)]
    .map((building) => {
      const times = finished.filter((one) => one === building).length;
      return `${nameOf(building)}${times > 1 ? ` x${times}` : ""}`;
    })
    .join(", ");

const doneText = ({ finished, paid, takenOut, putIn }: Done): string =>
  [
    finished.length > 0 && `finished ${finishedText(finished)}`,
    paid.length > 0 && `paid ${paid.map(paidText).join(", ")}`,
    takenOut.length > 0 && `took out ${takenOut.map(nameOf).join(", ")}`,
    putIn.length > 0 &&
      `put in ${putIn.map(({ building, slot }) => `${nameOf(building)} (Build slot ${slot + 1})`).join(", ")}`,
  ]
    .filter((part) => part !== false)
    .join("; ");

export const runBuildings = async (
  deps: ModeDeps,
  list?: readonly BuildingLevel[]
): Promise<void> => {
  const problem = list === undefined ? null : listProblem(list);
  if (problem !== null) {
    throw new Error(
      `nothing done: the levels to pay are not valid, ${problem}`
    );
  }
  const saved = savedConstruction(deps);
  if (saved !== null) {
    await inConstruction(deps, () => onBuildingsTab(deps, saved, list));
  }
};

const onBuildingsTab = async (
  deps: ModeDeps,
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

  /** In a round the level is known: another one on the screen ends the job. */
  const finish = async (building: number, known?: number): Promise<void> => {
    const before = await openPanel(building);
    const { level, button } = before;
    if (known !== undefined && level !== known) {
      throw new Error(
        `finish level ${known + 1} of ${nameOf(building)}: its panel shows level ${level}, not ${known}`
      );
    }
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
    account.buildSlots = account.buildSlots.map((one) =>
      one === building ? "empty" : one
    );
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

  /** Pays the next level, unless that is above `upTo`. In a round the level
   *  is known: another one on the screen ends the job. */
  const pay = async (
    building: number,
    upTo: number,
    known?: number
  ): Promise<void> => {
    const panel = await openPanel(building);
    if (known !== undefined && panel.level !== known) {
      throw new Error(
        `pay ${levelText({ building, level: known + 1 })}: its panel shows level ${panel.level}, not ${known}`
      );
    }
    if (panel.level >= upTo) {
      log("info", `${levelText({ building, level: upTo })} is paid already`);
      return;
    }
    const level = panel.level + 1;
    const step = { building, level };
    const paid = priceNow(step);
    if (panel.button === "short") {
      log("info", `not paid: the salts for ${paidText(paid)} are not there`);
      return;
    }
    if (panel.button !== "upgrade") {
      log("info", `not paid: ${levelText(step)} is not built yet`);
      return;
    }
    const shown = await readPrice(game, building);
    if (shown !== null && shown !== paid.price) {
      throw new Error(
        `pay ${paidText(paid)}: its panel asks for ${shown}, so it was not paid`
      );
    }
    if (shown === null && known !== undefined) {
      log("warn", `not paid: the price of ${levelText(step)} does not read`);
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
      const texts = steps.map((step) =>
        list === undefined
          ? paidText(priceNow(step))
          : `${nameOf(step.building)} up to ${step.level}`
      );
      log("info", `to pay: ${texts.join(", ")}`);
    }
    for (const { building, level } of steps) {
      await pay(building, level);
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

  /** Clicks the BUILD of the open panel. STOP says that the Building lies in
   *  its Build slot, but one that is Full by the first look reads BUILD as
   *  before, and another click would finish it. So the Build slot says it too. */
  const pressIn = (
    step: string,
    building: number,
    slot: number,
    from: BuildingPanel
  ): Promise<void> => {
    let isIn = false;
    const stateText = (panel: BuildingPanel, taken: boolean): string =>
      `${panelText(panel)}, Build slot ${taken ? "taken" : "empty"}`;
    return reachOrStop(deps, step, {
      read: async () => {
        const panel = await readPanel(game, building);
        const seen = (await readBuildSlots(game))[slot];
        isIn = panel?.button === "stop" || (panel !== null && !!seen?.taken);
        return panel === null || !seen ? null : stateText(panel, seen.taken);
      },
      isThere: () => isIn,
      from: stateText(from, false),
      click: panelButton(building),
    });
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
    if (to === "out" && button === "build") {
      // It filled up meanwhile, and the click for it is another one.
      await finish(building);
      return;
    }
    if (button !== before) {
      throw new Error(`${step}: its button reads "${button}"`);
    }
    if (to === "in") {
      await pressIn(step, building, slot, panel);
    } else {
      await press(step, building, panel, (seen) => seen.button === after);
    }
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
        account.buildSlots[slot] = "empty";
      }
    }
    for (const { slot, wanted } of changes) {
      if (wanted !== null && wanted !== "empty") {
        await useSlot(wanted.building, slot, "in");
        account.buildSlots[slot] = wanted.building;
      }
    }
  };

  /** What the Build slots hold now against `before`. */
  const noteMoves = (before: ConstructionSave["buildSlots"]): void => {
    const after = account.buildSlots;
    for (const [slot, was] of before.entries()) {
      const is = after[slot];
      if (typeof was === "number" && !after.includes(was)) {
        done.takenOut.push(was);
      }
      if (typeof is === "number" && is !== was) {
        done.putIn.push({ building: is, slot });
      }
    }
  };

  // ── Rounds ───────────────────────────────────────────────────────────────

  /** Puts these in, and takes out only what is in their way. */
  const putIn = async (
    slots: readonly PlannedBuildSlot[],
    quick: ReadonlySet<number>
  ): Promise<void> => {
    for (const { slot, now: is, wanted } of slots) {
      const there = is === null || is === "empty" ? null : is.building;
      const to = wanted === null || wanted === "empty" ? null : wanted.building;
      if (
        there !== null &&
        there !== to &&
        (quick.has(there) || (to !== null && quick.has(to)))
      ) {
        await useSlot(there, slot, "out");
        account.buildSlots[slot] = "empty";
      }
    }
    for (const building of quick) {
      if (!account.buildSlots.includes(building)) {
        const slot = account.buildSlots.indexOf("empty");
        await useSlot(building, slot, "in");
        account.buildSlots[slot] = building;
      }
    }
  };

  /** Waits until they are Full, and says which are. */
  const waitForFull = async (
    quick: readonly { building: number; hours: number }[]
  ): Promise<Set<number>> => {
    const isUnmarked = (building: number) =>
      account.buildings[building]!.level === 0;
    const marked = quick.filter(({ building }) => !isUnmarked(building));
    await wait(
      Math.max(
        marked.length < quick.length ? PANEL_SAYS_MS : 0,
        ...quick.map(({ hours }) => hours * 3_600_000)
      )
    );
    const end = now() + FILLS_LATE_MS;
    let marks = await readMarks(game);
    const isMissing = ({ building }: { building: number }) =>
      !isFull(building, marks[building]!);
    while (marked.some(isMissing) && now() < end) {
      await wait(POLL_MS);
      marks = await readMarks(game);
    }
    const full = new Set<number>();
    for (const one of quick) {
      // In its Build slot, only a Full one has BUILD on its panel.
      const isThere = isUnmarked(one.building)
        ? (await openPanel(one.building)).button === "build"
        : !isMissing(one);
      if (isThere) {
        full.add(one.building);
      }
    }
    return full;
  };

  /** Up to which level a Building may be paid now: by the list, or by the
   *  plan. */
  const payableTo = (building: number): number => {
    const level = account.buildings[building]!.level!;
    if (list !== undefined) {
      return list.find((one) => one.building === building)?.level ?? 0;
    }
    const { pay: planned } = planBuildings(account, { buildRate });
    return planned.some((one) => one.building === building) ? level + 1 : 0;
  };

  /** Finishes and pays what fills within a minute, over and over, and lays the
   *  Build slots after that. */
  const layInRounds = async (trimmedSlots: number): Promise<void> => {
    /** Not Full when they should have been: not waited for again. */
    const late = new Set<number>();
    const end = now() + ROUNDS_MS;
    for (let round = 0; ; round++) {
      const slots = planSlots(trimmedSlots);
      const quick = quickInSlots(slots).filter(
        ({ building }) => !late.has(building)
      );
      const names = quick.map(({ building }) => nameOf(building)).join(", ");
      if (quick.length === 0 || round === ROUNDS || now() >= end) {
        if (quick.length > 0) {
          log("info", `left for the next Run after ${round} rounds: ${names}`);
        }
        await fillSlots(slots);
        return;
      }
      log("info", `round ${round + 1}: Full within a minute: ${names}`);
      await putIn(slots, new Set(quick.map(({ building }) => building)));
      await closePanel();
      const full = await waitForFull(quick);
      for (const { building } of quick) {
        if (!full.has(building)) {
          log("warn", `${nameOf(building)} is not Full when it should be`);
          late.add(building);
          continue;
        }
        const level = account.buildings[building]!.level!;
        await finish(building, level);
        const upTo = payableTo(building);
        if (upTo > level) {
          await pay(building, upTo, level);
        }
      }
      await closePanel();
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
    const before = [...account.buildSlots];
    try {
      await layInRounds(trimmedSlots);
    } finally {
      noteMoves(before);
    }

    const { missingSalts } = planBuildings(account, { buildRate });
    for (const { salt, needed, there } of missingSalts) {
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
