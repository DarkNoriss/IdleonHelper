// What a row of the Due list's table is made of (#674, ADR 0092). A new thing
// to do is a Script plus one row; nothing else of the list knows any of them.
import type { NavigationPage } from "../../mainview/app/page-ids";
import type { DueState, NextDue } from "../../shared/due-list";
import type { RawJson } from "../../types/raw-json";
import type { AppState, ScriptMap } from "../../types/scripts";
import type { WorkEnd } from "../scripts/define-script";

/** A Script's Auto as the main process knows it. */
export type AutoFacts = {
  /** Whether it is in the Queue. */
  readonly isOn: boolean;
  /** Its last args; null when it never had any. */
  readonly args: readonly unknown[] | null;
  /** The modes of the Script's other Queue items, waiting or running. */
  readonly otherModes: readonly string[];
};

/** What a due rule may go by. It reads no clock of its own. */
export type DueFacts = {
  readonly save: RawJson;
  /** When the app got the Save, by our clock. */
  readonly receivedAt: number;
  readonly now: number;
  /** What the Scripts remember. */
  readonly state: AppState;
  /** Of the row's own Script. */
  readonly auto: AutoFacts;
  /** When the last whole Run of the Script's Auto that did its work started:
   *  it counts for that Game day. */
  readonly lastDoneAt: number | null;
  /** The answer of the row's own `plan.make`, or why there is none. */
  readonly plan: unknown;
};

/** One thing that an entry's Run does. */
export type DuePart = {
  readonly label: string;
  /** The Script's jobs or modes that do it. */
  readonly does: readonly string[];
  /** Those that do only a part of it. */
  readonly partlyBy?: readonly string[];
  readonly state: DueState;
  readonly why: string;
  /** Its switch is off: the player does it. */
  readonly isOff?: boolean;
  /** What a Script remembers says it, so the Save's age does not matter. */
  readonly fromMemory?: boolean;
  /** "Not due" holds no longer than this: the daily reset. */
  readonly until?: number | null;
  readonly waitsForPlan?: boolean;
};

/** `byRate`: worked out by the Save's rates, so it holds only while those are
 *  trusted. */
export type DueTime = NextDue & { readonly byRate: boolean };

export type Told = {
  readonly parts: readonly DuePart[];
  /** When some of it comes due. */
  readonly next: readonly DueTime[];
};

/** A plan the due rule needs and that takes long. It is made only when nothing
 *  else of the entry is due. */
export type EntryPlan = {
  /** Beside the Save, all that the plan depends on; null when there can be
   *  none. */
  readonly key: (facts: DueFacts) => string | null;
  readonly make: (facts: DueFacts) => unknown;
};

export type DueRow = {
  readonly id: string;
  readonly name: string;
  readonly script: {
    readonly id: keyof ScriptMap;
    /** The jobs a Run for it is asked for. */
    readonly jobs: readonly string[] | "all";
  };
  /** null when the Save holds nothing of it. */
  readonly due: (facts: DueFacts) => Told | null;
  readonly plan?: EntryPlan;
  readonly spends: string;
  /** Whether the Daily Auto plays it until the player sets its switch: only
   *  after its live check, and the owner's yes to what it spends (ADR 0092). */
  readonly startsOn: boolean;
  readonly page: NavigationPage;
  /** Its line in the day's summary. */
  readonly summary: (end: WorkEnd) => string;
} & (
  | {
      readonly kind: "short";
      /** The id of the Daily step it does a part of; null for none. */
      readonly step: string | null;
    }
  | { readonly kind: "step" }
);

/** A summary line from what a Run that did its work brings. */
export const summaryLine =
  (name: string, done: string) =>
  (end: WorkEnd): string => {
    switch (end.kind) {
      case "done":
        return `${name}: ${done}`;
      case "nothingDue":
        return `${name}: nothing was due, ${end.why}`;
      case "failed":
        return `${name}: failed, ${end.why}`;
      case "away":
        return `${name}: not done yet, ${end.why}`;
      case "moreToday":
        return `${name}: not over yet, ${end.why}`;
    }
  };

/** Parsed once for all the rows of one look at a Save. */
export const oncePerSave = <T>(
  read: (facts: DueFacts) => T
): ((facts: DueFacts) => T) => {
  const known = new WeakMap<RawJson, { value: T }>();
  return (facts) => {
    const had = known.get(facts.save);
    if (had !== undefined) {
      return had.value;
    }
    const value = read(facts);
    known.set(facts.save, { value });
    return value;
  };
};
