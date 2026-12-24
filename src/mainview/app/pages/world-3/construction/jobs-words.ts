// The Buildings, trash and collect rows and "left to you" in words.
import {
  BUILDINGS,
  type BuildingsPlan,
  type InBuildSlot,
  type PlannedBuildSlot,
  type TrimmedSource,
} from "@/shared/construction/buildings";
import { MOST_WAITING } from "@/shared/construction/makers";
import { JEWEL_COG_NEEDS_WAITING } from "@/shared/daily-allowance";
import type { ConstructionGlance } from "./glance";
import type { BuildingGlance } from "./jobs-glance";
import type { BoardPlan } from "./plan-job";
import type { BoardPlanState } from "./use-board-plan";
import { and, atLeastText, count, span, whole } from "./words";

const parts = (texts: readonly (string | false)[]): string =>
  texts.filter((text) => text !== false && text !== "").join(" · ");

// ── Buildings ───────────────────────────────────────────────────────────────

export const buildingName = (building: number): string =>
  BUILDINGS[building]?.name ?? "a Building the app does not know";

const names = (buildings: readonly number[]): string =>
  and(buildings.map(buildingName));

const timeToFull = (
  { atLeast }: ConstructionGlance,
  hours: number | null,
  longest = false
): string => {
  if (hours === null) {
    return "unknown";
  }
  if (!Number.isFinite(hours)) {
    return atLeast.buildRate ? "unknown" : "never: the build rate is 0";
  }
  if (hours < 1 / 60) {
    return "under a minute";
  }
  return `${atLeast.buildRate || longest ? "at most" : "about"} ${span(hours)}`;
};

const saltsText = ({ payable }: BuildingGlance): string =>
  payable === null
    ? "unknown whether they are there"
    : payable
      ? "they are there"
      : "too few are there";

/** What the next level of a Building waits for. */
export const waitsFor = (
  glance: ConstructionGlance,
  one: BuildingGlance
): string => {
  const { building, hours, slot, state } = one;
  switch (state) {
    case "full":
      return `Full Building: to be finished in the game, then its salts (${saltsText(one)})`;
    case "unpaid":
      return `Unpaid level: its salts (${saltsText(one)})`;
    case "locked":
      return `the first level of ${buildingName(building - 1)}`;
    case "open": {
      if (slot === null) {
        const time = timeToFull(glance, hours);
        return `a Build slot; time in a Trimmed slot then: ${time}`;
      }
      const { trimmed } = glance.jobs.buildings.slots[slot]!;
      return `build rate; time to full: ${timeToFull(glance, hours, trimmed === null)}`;
    }
  }
};

const isAtHighest = (
  { jobs: { buildings } }: ConstructionGlance,
  building: number
): boolean =>
  !buildings.unread.includes(building) &&
  !buildings.order.some((one) => one.building === building);

export type BuildSlotWords = {
  trimmed: string;
  holds: string;
  state: string;
  /** What the Building order has for it when that is something else. */
  wanted: string;
};

export const buildSlotWords = (
  glance: ConstructionGlance,
  { now, owned, slot, trimmed, wanted }: PlannedBuildSlot
): BuildSlotWords => {
  const { yellowJellyfish } = glance.jobs.leftToYou;
  if (owned === false) {
    return { trimmed: "", holds: "not owned", state: "", wanted: "" };
  }
  const isFull = (one: InBuildSlot) =>
    glance.jobs.buildings.order.some(
      ({ building, state }) => building === one.building && state === "full"
    );
  const holds =
    now === null
      ? "unknown"
      : now === "empty"
        ? "empty"
        : buildingName(now.building);
  const state =
    now === null || now === "empty"
      ? owned === null
        ? "unknown whether you have it"
        : ""
      : isFull(now)
        ? "full"
        : isAtHighest(glance, now.building)
          ? "at its highest level"
          : `time to full: ${timeToFull(glance, now.hoursToFull, trimmed === null)}`;
  const forJellyfish =
    slot === glance.jobs.buildings.slots.length - 1 &&
    yellowJellyfish !== false;
  const same =
    typeof wanted === "object" && typeof now === "object"
      ? wanted?.building === now?.building
      : wanted === now;
  return {
    trimmed:
      trimmed === null
        ? "unknown whether Trimmed"
        : trimmed
          ? "Trimmed"
          : "not Trimmed",
    holds,
    state,
    wanted:
      wanted === "empty" && forJellyfish
        ? yellowJellyfish === null
          ? "best empty, should you have the Yellow Jellyfish"
          : "best empty, for the Yellow Jellyfish"
        : wanted === null || same
          ? ""
          : wanted === "empty"
            ? glance.jobs.buildings.order.some(
                ({ payable, state }) => state !== "locked" && payable === null
              )
              ? "unknown what can go in, as the salts are"
              : "nothing can go in now"
            : `by the Building order: ${buildingName(wanted.building)}`,
  };
};

export const buildingsText = ({ jobs }: ConstructionGlance): string => {
  const { order, slots, unread } = jobs.buildings;
  const full = order.filter(({ state }) => state === "full").length;
  const unpaid = order.filter(({ state }) => state === "unpaid").length;
  if (full > 0 || unpaid > 0) {
    return and([
      ...(full > 0 ? [count(full, "Full Building")] : []),
      ...(unpaid > 0 ? [count(unpaid, "Unpaid level")] : []),
    ]);
  }
  if (unread.length === BUILDINGS.length) {
    return "The Buildings cannot be read";
  }
  const levelling = order.filter(({ slot }) => slot !== null).length;
  return levelling > 0
    ? `${count(levelling, "Building is", "Buildings are")} levelling`
    : slots.every(({ now }) => now === null)
      ? "The Build slots cannot be read"
      : "No Building is levelling";
};

export const buildingsMore = ({ jobs }: ConstructionGlance): string => {
  const { order, slots, trimmedSlots, unread } = jobs.buildings;
  const full = order.flatMap(({ building, state }) =>
    state === "full" ? [building] : []
  );
  const empty = slots.filter(
    ({ now, owned }) => now === "empty" && owned
  ).length;
  return parts([
    full.length > 0 &&
      `${names(full)} ${full.length === 1 ? "takes" : "take"} nothing more in until finished`,
    empty > 0 && `${count(empty, "Build slot")} empty`,
    `Trimmed slots: ${atLeastText(trimmedSlots)}`,
    unread.length > 0 &&
      unread.length < BUILDINGS.length &&
      `${count(unread.length, "Building")} cannot be read`,
  ]);
};

/** What the lists of the Buildings row leave out or cannot say. */
export const buildingsNotes = ({ jobs }: ConstructionGlance): string[] => {
  const { highest, order, trimmedSlots, unread } = jobs.buildings;
  const notes = [];
  if (!trimmedSlots.exact) {
    notes.push(
      `The Save proves ${count(trimmedSlots.atLeast, "Trimmed slot")}; there may be more, which only the game's screen shows`
    );
  }
  if (highest.atLeast > 0) {
    notes.push(
      `${count(highest.atLeast, "Building is", "Buildings are")} at the highest level${highest.exact ? "" : " as far as the Save shows"} and not in this list`
    );
  }
  if (unread.length > 0) {
    notes.push(
      `The Save does not give the level of ${count(unread.length, "Building")}, not in this list: ${names(unread)}`
    );
  }
  if (order.some(({ payable }) => payable === null)) {
    notes.push(
      "The Save does not say how many salts there are, or what they cost"
    );
  }
  return notes;
};

// ── Trash ───────────────────────────────────────────────────────────────────

/** The places of the Surplus Cogs, without any that the plan uses. */
export const trashList = (
  { jobs, today }: ConstructionGlance,
  { used }: BoardPlan
): number[] => {
  const inUse = new Set(used);
  return jobs.trash.surplus.filter((place) => !inUse.has(today.layout[place]!));
};

export const trashText = (
  glance: ConstructionGlance,
  state: BoardPlanState
): string => {
  if (state.kind !== "ready") {
    return state.kind === "planning"
      ? "Surplus Cogs: planning…"
      : "Surplus Cogs: unknown without a plan for the Cog board";
  }
  const { length } = trashList(glance, state.plan);
  return length === 0 ? "No Surplus Cogs" : count(length, "Surplus Cog");
};

export const trashMore = ({ jobs }: ConstructionGlance): string => {
  const { spare, unread } = jobs.trash;
  return parts([
    `${count(spare, "Cog lies", "Cogs lie")} on Spare places`,
    unread > 0 && `${unread} of them cannot be read`,
  ]);
};

// ── Collect ─────────────────────────────────────────────────────────────────

const orUnknown = (n: number | null): string =>
  n === null ? "unknown" : `${n}`;

export const waitingText = (waiting: number | null): string =>
  waiting === MOST_WAITING
    ? `${waiting}, the most that can`
    : orUnknown(waiting);

export const jewelCogsText = ({ jobs }: ConstructionGlance): string => {
  const { jewelCogsADay: aDay, jewelCogsLeft: left, waiting } = jobs.collect;
  if (aDay === 0) {
    return "none a day: they need Super Bit 33";
  }
  const ultis = waiting.at(-1) ?? null;
  return [
    left === null ? "unknown" : `${left}`,
    aDay === null ? "how many a day is unknown" : `of ${aDay} a day`,
    ...(left !== 0 && ultis !== null && ultis < JEWEL_COG_NEEDS_WAITING
      ? [`too few Ulti Cogs wait: they come from ${JEWEL_COG_NEEDS_WAITING} on`]
      : []),
  ].join(", ");
};

export const freeText = ({ jobs }: ConstructionGlance): string => {
  const { atLeast, atMost } = jobs.collect.freeSparePlaces;
  return atLeast === atMost ? `${atLeast}` : `at least ${atLeast}`;
};

export const keptFreeText = ({ jobs }: ConstructionGlance): string => {
  const { keptFree, smallCogsADay } = jobs.collect;
  return keptFree === null
    ? "unknown: the Save does not say how many Small cogs come a day"
    : `${keptFree}: two days of Small cogs, ${smallCogsADay} a day, plus 4 to move Cogs around in`;
};

export const collectText = ({ jobs }: ConstructionGlance): string => {
  const known = jobs.collect.waiting.filter((n) => n !== null);
  if (known.length === 0) {
    return "Cogs waiting: unknown";
  }
  const all = known.reduce((sum, n) => sum + n, 0);
  return `${known.length < jobs.collect.waiting.length ? "at least " : ""}${count(all, "Cog waits", "Cogs wait")} at the makers`;
};

export const collectMore = (glance: ConstructionGlance): string => {
  const { jewelCogsADay, jewelCogsLeft, keptFree } = glance.jobs.collect;
  return parts([
    jewelCogsADay !== 0 && `Jewel Cogs left today: ${orUnknown(jewelCogsLeft)}`,
    `free Spare places: ${freeText(glance)}, to be kept free: ${orUnknown(keptFree)}`,
  ]);
};

// ── Left to you ─────────────────────────────────────────────────────────────

const TRIMMED_SOURCES: Record<TrimmedSource, string> = {
  nitrogenAtom: "the first level of the Nitrogen atom",
  inevitableBuilder: "the legend talent Inevitable Builder",
  gambit: "Gambit bonus 9",
  eventShop: "Golden Square of the Event Shop",
  minehead: "Minehead bonus 18, for more than 18 opponents beaten",
  sapphireRhinestone:
    "the lab jewel Sapphire Rhinestone, once the lab line reaches it",
};

const level = (n: number | null): string =>
  n === null ? "level unknown" : `level ${n} now`;
const bought = (n: number | null): string =>
  n === null ? "how many you bought is unknown" : `${n} bought`;

export const missingSaltsText = (
  salts: BuildingsPlan["missingSalts"]
): string =>
  salts
    .map(
      ({ needed, salt, there }) =>
        `salt ${salt}: ${whole(needed)} needed, ${there === null ? "unknown how many are" : whole(there)} there`
    )
    .join("; ");

export type LeftToYou = { key: string; title: string; text: string };

export const leftToYou = ({ jobs }: ConstructionGlance): LeftToYou[] => {
  const { jellyfishPick, missingSalts, more, yellowJellyfish } = jobs.leftToYou;
  const items: LeftToYou[] = [];
  if (missingSalts.length > 0) {
    items.push({
      key: "salts",
      title: "Refinery salts for Unpaid levels, those of Full Buildings too",
      text: `${missingSaltsText(missingSalts)}. Only the storage chest and the inventory of the character played last count, not what lies in the Refinery's boxes`,
    });
  }
  if (jellyfishPick || (jellyfishPick === null && yellowJellyfish)) {
    items.push({
      key: "jellyfish",
      title: "Yellow Jellyfish",
      text: jellyfishPick
        ? "a pick waits in the Menagerie"
        : "unknown whether a pick waits in the Menagerie",
    });
  }
  if (more.trimmedSlots) {
    const { has, missing, unknown } = more.trimmedSlots;
    const named = (sources: TrimmedSource[]) =>
      sources.map((source) => TRIMMED_SOURCES[source]).join("; ");
    items.push({
      key: "trimmed",
      title: `One more Trimmed slot (${atLeastText(has)} now)`,
      text: [
        missing.length > 0 ? `each of these adds one: ${named(missing)}` : "",
        unknown.length > 0 ? `Unknown whether you have: ${named(unknown)}` : "",
      ]
        .filter((text) => text !== "")
        .join(". "),
    });
  }
  if (more.buildSlots) {
    const { gemShop, has, merit } = more.buildSlots;
    items.push({
      key: "build",
      title: `One more Build slot (${atLeastText(has)} of ${jobs.buildings.slots.length} now)`,
      text: `the gem shop (${bought(gemShop)}) or 2 levels of the World 3 merit for Build slots (${level(merit)})`,
    });
  }
  if (more.sparePlaces) {
    const { bribe, gemShop, has, vial } = more.sparePlaces;
    items.push({
      key: "spare",
      title: `More Spare places (${atLeastText(has)} of 120 now)`,
      text: [
        `4 for each in the gem shop (${bought(gemShop)})`,
        ...(bribe
          ? []
          : [
              `4 for the bribe Taxidermied Cog Pouches (${bribe === null ? "unknown whether you have it" : "not bought"})`,
            ]),
        `levels of the vial Bubonic Burp (${level(vial)})`,
      ].join("; "),
    });
  }
  return items;
};
