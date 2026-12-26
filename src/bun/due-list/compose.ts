// The Due list as the player reads it: what each row said by the Save, with
// what Runs did since put over it (#674, ADR 0092). Cheap, and it parses
// nothing, so the main thread asks it the moment a Run ends.
import { TRUSTED_MS } from "../../shared/construction/due";
import { HUNT_JOBS } from "../../shared/construction/hunt";
import type { DueEntry, DueState } from "../../shared/due-list";
import { SAVE_TRAVEL_MS } from "../../shared/save-lag";
import type { WorkEnd } from "../scripts/define-script";
import type { DuePart, DueRow } from "./entry";
import type { RawEntry } from "./work-out";

/** A Run that is over, as far as it bears on what is due. */
export type EndedRun = {
  readonly scriptId: string;
  /** Its one-use mode; null for an Auto's Run, which does every job. */
  readonly mode: string | null;
  /** The only jobs that an Auto's or a Cog hunt's Run was for; null for all it
   *  does. */
  readonly jobs: readonly string[] | null;
  /** What it says of its work; null when it does not say, as it was stopped,
   *  failed, or was in another mode. */
  readonly work: WorkEnd | null;
  readonly at: number;
};

export type Seen = {
  readonly receivedAt: number;
  /** When the game data of that Save first came. */
  readonly builtAt: number;
  /** When the rows were asked. */
  readonly askedAt: number;
  readonly now: number;
  /** Oldest first. */
  readonly ends: readonly EndedRun[];
};

/** Whether a Save can show all that a Run did. */
export const isShown = (end: EndedRun, builtAt: number): boolean =>
  builtAt > end.at + SAVE_TRAVEL_MS;

/** What was true at `at` counts only so long: by then a newer Save comes, or
 *  the game is closed. */
const isRecent = (at: number, now: number): boolean => now <= at + TRUSTED_MS;

type Composed = {
  readonly entry: DueEntry;
  /** The key of the plan that would tell more. */
  readonly wantsPlan: string | null;
  /** When it may read differently without a new Save; null for never. */
  readonly changesAt: number | null;
};

const WAITS =
  "it waits for a Save from after the last Run, which did not say what it left";
const LONG_AGO =
  "a Run did it a while ago, and no newer Save shows what is left";
const NEW_DAY =
  "the daily reset has passed, and no newer Save shows the new day yet";

type Cover = "whole" | "partly" | "no";

/** The jobs a Run did, or may have done; null for every one. */
const didOf = ({ mode, jobs }: EndedRun): readonly string[] | null =>
  mode === null ? jobs : mode === "hunt" ? (jobs ?? HUNT_JOBS) : [mode];

const coverOf = (end: EndedRun, part: DuePart): Cover => {
  const did = didOf(end);
  if (did === null) {
    return "whole";
  }
  return part.does.some((job) => did.includes(job))
    ? "whole"
    : part.partlyBy?.some((job) => did.includes(job))
      ? "partly"
      : "no";
};

/** What a part says after the Run, until a newer Save tells. */
const afterRun = (
  part: DuePart,
  { work, at }: EndedRun,
  cover: Exclude<Cover, "no">,
  now: number
): DuePart => {
  if (part.state === "not due") {
    return part;
  }
  const isDone =
    cover === "whole" && (work?.kind === "done" || work?.kind === "nothingDue");
  if (isDone && !isRecent(at, now)) {
    return { ...part, state: "not known", why: LONG_AGO, waitsForPlan: false };
  }
  return isDone
    ? {
        ...part,
        state: "not due",
        why:
          work.kind === "done"
            ? "a Run has done it"
            : `the last Run found nothing due: ${work.why}`,
        waitsForPlan: false,
      }
    : { ...part, state: "not known", why: WAITS, waitsForPlan: false };
};

const partNow = (part: DuePart, seen: Seen, ends: readonly EndedRun[]) => {
  const { askedAt, builtAt, now } = seen;
  const end = ends.findLast(
    (one) =>
      coverOf(one, part) !== "no" &&
      // What a Script remembers was asked anew after the Run.
      (one.at > askedAt || (!part.fromMemory && !isShown(one, builtAt)))
  );
  const told: DuePart =
    part.state === "not due" && part.until != null && part.until <= now
      ? { ...part, state: "not known", why: NEW_DAY }
      : part;
  return end === undefined
    ? told
    : afterRun(
        told,
        end,
        coverOf(end, told) === "partly" ? "partly" : "whole",
        now
      );
};

/** One reason to come, else what is not known, else why not. */
const stateOf = (parts: readonly DuePart[]): DueState =>
  parts.some(({ state }) => state === "due")
    ? "due"
    : parts.some(({ state }) => state === "not known")
      ? "not known"
      : "not due";

const linesOf = (parts: readonly DuePart[], state: DueState): string[] => {
  const those = parts.filter((part) => part.state === state);
  const doing = those.filter(({ isOff }) => !isOff);
  const shown = doing.length > 0 ? doing : those;
  const isOne = parts.length === 1;
  return [
    ...new Set(
      isOne || new Set(shown.map(({ why }) => why)).size === 1
        ? shown.map(({ why }) => why)
        : shown.map(({ label, why }) => `${label}: ${why}`)
    ),
  ];
};

const soonest = (times: readonly number[]): number | null =>
  times.length === 0 ? null : Math.min(...times);

export const composeEntry = (
  row: DueRow,
  { told, error, lacksPlan }: RawEntry,
  seen: Seen
): Composed => {
  const { receivedAt, builtAt, now } = seen;
  const base = {
    id: row.id,
    kind: row.kind,
    step: row.kind === "short" ? row.step : null,
    name: row.name,
    page: row.page,
    spends: row.spends,
  };
  if (told === null) {
    return {
      entry: {
        ...base,
        state: "not known",
        isByRun: false,
        why: [
          error === null
            ? "the Save says nothing of it"
            : `it could not be worked out: ${error}`,
        ],
        next: null,
      },
      wantsPlan: null,
      changesAt: null,
    };
  }

  const ends = seen.ends.filter(({ scriptId }) => scriptId === row.script.id);
  const parts = told.parts.map((part) => partNow(part, seen, ends));
  const last = ends.findLast(
    ({ mode, jobs }) => mode === null && jobs === null
  );
  // The Auto itself says that its day's work goes on.
  const more =
    row.kind === "step" &&
    last?.work?.kind === "moreToday" &&
    !isShown(last, builtAt) &&
    isRecent(last.at, now)
      ? last.work.why
      : null;
  const state = more === null ? stateOf(parts) : "due";
  const isByRun =
    state === "not due" &&
    parts.some((part, i) => part.state !== told.parts[i]!.state);
  const off = parts.flatMap(({ isOff, label }) => (isOff ? [label] : []));
  const why = more === null ? linesOf(parts, state) : [more];

  const isTrusted = isRecent(receivedAt, now);
  const coming = told.next.filter(({ at }) => at > now);
  const next = coming
    .filter(({ byRate }) => isTrusted || !byRate)
    .reduce<(typeof coming)[number] | null>(
      (first, one) => (first === null || one.at < first.at ? one : first),
      null
    );
  const isTooOld = !isTrusted && told.next.some(({ byRate }) => byRate);
  return {
    entry: {
      ...base,
      state,
      isByRun,
      ...(off.length > 0 && { off }),
      why,
      next:
        state === "due"
          ? null
          : isTooOld
            ? "unknown"
            : next && { at: next.at, what: next.what, atMost: next.atMost },
    },
    wantsPlan:
      state === "not known" && parts.some(({ waitsForPlan }) => waitsForPlan)
        ? lacksPlan
        : null,
    changesAt: soonest([
      ...coming.map(({ at }) => at),
      ...told.parts.flatMap(({ until }) =>
        until != null && until > now ? [until] : []
      ),
      ...(isTrusted && coming.some(({ byRate }) => byRate)
        ? [receivedAt + TRUSTED_MS + 1]
        : []),
      ...ends.flatMap(({ at }) =>
        isRecent(at, now) ? [at + TRUSTED_MS + 1] : []
      ),
    ]),
  };
};
