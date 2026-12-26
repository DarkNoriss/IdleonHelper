// The words for what is due in Construction and why (#521), for the page and
// Construction Auto's log.
import type { DueWords } from "../research/due-words";
import { BUILDINGS } from "./buildings";
import type {
  DueReason,
  LaterEvent,
  NotDueReason,
  UnknownReason,
  Verdict,
} from "./due";
import { placeText } from "./place-words";

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const names = (buildings: readonly number[]): string =>
  buildings.map((building) => BUILDINGS[building]?.name).join(", ");

const isAre = (n: number): string => (n === 1 ? "is" : "are");

const dueText = (why: DueReason): string => {
  switch (why.kind) {
    case "full": {
      const { buildings, byNow } = why;
      return byNow
        ? `${names(buildings)} should be full by now, by the build rate of the last Save`
        : `${names(buildings)} ${isAre(buildings.length)} full, and ${buildings.length === 1 ? "takes" : "take"} nothing more in`;
    }
    case "payable":
      return `the salts are there for the Unpaid level of ${names(why.buildings)}`;
    case "emptySlots":
      return `${count(why.count, "empty Build slot")} can take a Building`;
    case "flagsFull":
      return why.byNow
        ? `${count(why.count, "Flag")} should be full by now, by the Flaggy rate of the last Save`
        : `${count(why.count, "Flag")} ${isAre(why.count)} full`;
    case "flagsNotPlaced":
      return `${count(why.count, "Flag")} ${why.count === 1 ? "stands" : "stand"} nowhere, and a locked Cog slot can take ${why.count === 1 ? "it" : "them"}`;
    case "surplus":
      return `${count(why.count, "Surplus Cog")} to trash`;
    case "betterBoard":
      return `the plan gains ${Math.floor(why.gain * 1000) / 10}% for the Cog board goal; it is worth it from 1% on`;
    case "jewelCogs":
      return `${count(why.count, "Jewel Cog")} left today, and enough Ulti Cogs wait`;
    case "room":
      return `${count(why.count, "Spare place")} free above those kept free, and Cogs wait at the makers`;
  }
};

type Plain = Exclude<
  NotDueReason | UnknownReason,
  { buildings: number[] } | { count: number } | { room: number }
>["kind"];

const PLAIN: Record<Plain, string> = {
  off: "you do this",
  hunting: "a Cog hunt is on, and does this until it has ended",
  locked: "the character played last cannot open Construction yet",
  allHighest:
    "every Building is at its highest level, as far as the Save shows",
  levelling:
    "no Building is full, no salts can be paid and no Build slot can be filled",
  allOpen: "every Cog slot is open",
  sideColumnsLocked:
    "every Cog slot of the Cog board is open, and the Side columns are locked",
  filling: "the Flags still fill",
  noSurplus: "there is no Surplus Cog",
  goodBoard: "no plan found gains 1% for the Cog board goal",
  noJewelLeft: "no Jewel Cog is left today",
  tooFewUltis: "too few Ulti Cogs wait for a Jewel Cog",
  noFreePlace: "no Spare place is free for a Jewel Cog",
  nothingWaits: "no Cog waits at the makers",
  openUnknown:
    "the Save does not say whether the character played last can open Construction",
  maybeFull: "something should be full by now, but only a newer Save can tell",
  buildSlotsUnread: "the Save does not say all of the Build slots",
  sideColumnsUnknown: "the Save does not say whether the Side columns are open",
  planning: "it waits for the plan",
  noPlan: "there is no plan",
  jewelCogsUnknown:
    "the Save does not say how many Jewel Cogs are left today, or how many Ulti Cogs wait",
  waitingUnknown: "the Save does not say whether a Cog waits at the makers",
  freeUnknown: "the Save does not say how many Spare places are free",
  newerSave: "it waits for a Save that shows where the Cogs lie now",
  formulaOff:
    "the totals in the game were not those of the rules, so no Cog moves until Construction Auto is started again",
  totalsUnknown:
    "the Save does not say all that the totals in the game are checked by",
  keptFreeUnknown:
    "the Save does not say how many Small cogs come a day, so not how many Spare places to keep free",
};

const otherText = (why: NotDueReason | UnknownReason): string => {
  switch (why.kind) {
    case "fullNotTrimmed":
      return `${names(why.buildings)} ${isAre(why.buildings.length)} full, but not in a Trimmed slot, which alone is no reason to come`;
    case "saltsMissing":
      return `too few salts for the Unpaid level of ${names(why.buildings)}`;
    case "littleRoom":
      return `${count(why.room, "Spare place")} free above those kept free, and it takes 10`;
    case "trimmedUnknown":
      return `${names(why.buildings)} ${isAre(why.buildings.length)} full, but the Save does not say whether in a Trimmed slot`;
    case "saltsUnknown":
      return `the Save does not say whether the salts are there for the Unpaid level of ${names(why.buildings)}`;
    case "buildingsUnread":
      return `${count(why.count, "Building")} cannot be read`;
    case "locksUnread":
      return `of ${count(why.count, "Cog slot")} the Save does not say whether ${why.count === 1 ? "it is" : "they are"} open`;
    case "flagsUnread":
      return `of ${count(why.count, "Flag")} the Save does not say where ${why.count === 1 ? "it stands" : "they stand"}`;
    default:
      return PLAIN[why.kind];
  }
};

export const dueWords = (verdict: Verdict): DueWords => {
  const { due, why } = verdict;
  return due
    ? { state: "due", why: why.map(dueText).join("; ") }
    : {
        state: due === null ? "not known" : "not due",
        why: why.map(otherText).join("; "),
      };
};

/** What comes by itself, for the page's Later list and the Due list. */
export const laterText = (event: LaterEvent): string => {
  switch (event.kind) {
    case "reset":
      return "the daily reset";
    case "building":
      return `${BUILDINGS[event.building]?.name ?? "a Building the app does not know"} is full, by today's build rate`;
    case "cogSlot":
      return `the next Cog slot opens (${placeText(event.place)}), ${event.planned ? "with the plan for the Cog board" : "by today's Flaggy rate"}`;
  }
};
