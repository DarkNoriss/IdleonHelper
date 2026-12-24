// What the Buildings, trash and collect rows and "left to you" show of a Save
// (#513), as plain data. The page's worker works it out with the rest of the
// glance.
import {
  BUILDINGS,
  type BuildingsPlan,
  highestLevels,
  levelsToPay,
  type LevelsToPay,
  type OrderedBuilding,
  type PlannedBuildSlot,
  planBuildings,
  trimmedSlotsSeen,
  trimmedSpeed,
} from "@/shared/construction/buildings";
import {
  jellyfishPickWaits,
  type MoreSlots,
  moreSlots,
} from "@/shared/construction/left-to-player";
import {
  type ConstructionCogs,
  EMPTY,
  type Rates,
  SIDE_FROM,
  SPARE_FROM,
} from "@/shared/construction/rules";
import {
  freeSparePlaces,
  sparePlacesKeptFree,
} from "@/shared/construction/spare-places";
import { surplusCogs } from "@/shared/construction/surplus";
import { jewelCogsLeft } from "@/shared/daily-allowance";
import type { AtLeast, ConstructionSave } from "@/types/construction-save";

export type BuildingGlance = {
  building: number;
  /** As in the Save. */
  level: number;
  /** At least: a source the Save lacks may raise it. */
  highest: AtLeast;
  /** "full" and "unpaid" are as in the Save, also where the salts are there. */
  state: "full" | OrderedBuilding["state"];
  /** 0 to 7, the Build slot it holds. */
  slot: number | null;
  /** The part of the next level that is there, 0 to 1; null when unknown. */
  filled: number | null;
  /** What is left of it: in its Build slot, else in a Trimmed slot. */
  hours: number | null;
  /** Of the next level: which salt, 1 to 6, how many, and whether they are
   *  there once the cheaper Unpaid levels are paid. */
  salt: number;
  price: number | null;
  payable: boolean | null;
};

export type BuildingsGlance = {
  /** What a Run of the `buildings` mode pays, also for the levels that fill
   *  while it runs. */
  pay: LevelsToPay[];
  /** Every Building not at its highest level, in the Building order. */
  order: BuildingGlance[];
  /** How many are at their highest level, and whether the Save proves it. */
  highest: AtLeast;
  /** Those whose level cannot be read. */
  unread: number[];
  slots: PlannedBuildSlot[];
  trimmedSlots: AtLeast;
};

export type CollectGlance = {
  /** By maker: Nooby, Decent, Superb, Ulti. */
  waiting: (number | null)[];
  jewelCogsLeft: number | null;
  jewelCogsADay: number | null;
  smallCogsADay: number | null;
  freeSparePlaces: { atLeast: number; atMost: number };
  sparePlacesUsable: AtLeast;
  keptFree: number | null;
};

export type JobsGlance = {
  buildings: BuildingsGlance;
  trash: {
    /** The places of the Surplus Cogs, as indexes of `CogO`. */
    surplus: number[];
    /** How many Cogs lie on Spare places, and how many of those cannot be
     *  read. */
    spare: number;
    unread: number;
  };
  collect: CollectGlance;
  leftToYou: {
    missingSalts: BuildingsPlan["missingSalts"];
    /** Null when the Save does not say. */
    jellyfishPick: boolean | null;
    yellowJellyfish: boolean | null;
    more: MoreSlots;
  };
};

const buildingsGlance = (
  save: ConstructionSave,
  plan: BuildingsPlan,
  buildRate: number,
  trimmedSlots: number | undefined
): BuildingsGlance => {
  const highest = highestLevels(save);
  const speed = trimmedSpeed(save);
  const unread = save.buildings.flatMap(({ building, level, unpaid }) =>
    level === null || unpaid === null ? [building] : []
  );
  const ordered = new Map(plan.order.map((one) => [one.building, one]));
  const paid = new Map(plan.pay.map((one) => [one.building, one]));
  // One that its payment brings to its highest level is not in the order.
  const last = [...paid.keys()].filter((building) => !ordered.has(building));
  const buildings = [...last, ...ordered.keys()];

  const trimmedHours = (left: number, known: boolean): number | null =>
    known && speed !== null ? left / (buildRate * speed) : null;
  const hoursIn = (slot: number): number | null => {
    const now = plan.slots[slot]?.now;
    return typeof now === "object" ? (now?.hoursToFull ?? null) : null;
  };

  const order = buildings.map((building): BuildingGlance => {
    const saved = save.buildings[building]!;
    const next = ordered.get(building);
    const pay = paid.get(building);
    const slot = save.buildSlots.indexOf(building);
    const left = next?.left ?? 0;
    const known = saved.progress !== null;
    return {
      building,
      level: saved.level!,
      highest: highest[building]!,
      state: plan.finish.includes(building)
        ? "full"
        : saved.unpaid
          ? "unpaid"
          : next!.state,
      slot: slot === -1 ? null : slot,
      filled: known && next ? 1 - left / next.need : null,
      hours: slot === -1 ? trimmedHours(left, known) : hoursIn(slot),
      salt: BUILDINGS[building]!.salt,
      price: pay?.price ?? next?.price ?? null,
      payable: pay ? true : (next?.payable ?? null),
    };
  });

  const atHighest = save.buildings
    .map(({ building }) => building)
    .filter((one) => !buildings.includes(one) && !unread.includes(one));
  return {
    pay: levelsToPay(save, { buildRate, trimmedSlots }),
    order,
    highest: {
      atLeast: atHighest.length,
      exact: atHighest.every((building) => highest[building]!.exact),
    },
    unread,
    slots: plan.slots,
    trimmedSlots: plan.trimmedSlots,
  };
};

export const jobsGlance = (
  save: ConstructionSave,
  cogs: ConstructionCogs,
  { buildRate }: Rates,
  /** As the screen last showed them. */
  trimmedSeen: number | null = null
): JobsGlance => {
  const trimmedSlots = trimmedSlotsSeen(save, trimmedSeen);
  const plan = planBuildings(save, { buildRate, trimmedSlots });
  const more = moreSlots(save);
  const { yellowJellyfish } = save.bonuses;
  const isSpare = (place: number) => place >= SPARE_FROM && place < SIDE_FROM;
  return {
    buildings: buildingsGlance(save, plan, buildRate, trimmedSlots),
    trash: {
      surplus: surplusCogs(save, cogs),
      spare: cogs.layout.filter((id, place) => isSpare(place) && id !== EMPTY)
        .length,
      unread: cogs.unknown.cogs.filter(isSpare).length,
    },
    collect: {
      waiting: save.makers.map(({ waiting }) => waiting),
      jewelCogsLeft: jewelCogsLeft(save.daily),
      jewelCogsADay: save.daily.jewelCogsADay,
      smallCogsADay: save.daily.smallCogsADay,
      freeSparePlaces: freeSparePlaces(save),
      sparePlacesUsable: save.sparePlacesUsable,
      keptFree: sparePlacesKeptFree(save.daily),
    },
    leftToYou: {
      missingSalts: plan.missingSalts,
      jellyfishPick: jellyfishPickWaits(save),
      yellowJellyfish: yellowJellyfish === null ? null : yellowJellyfish > 0,
      more: {
        ...more,
        trimmedSlots: more.trimmedSlots && {
          ...more.trimmedSlots,
          has: plan.trimmedSlots,
        },
      },
    },
  };
};
