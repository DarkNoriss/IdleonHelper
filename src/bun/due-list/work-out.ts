// What the Due list's worker answers (#674, ADR 0014): it parses the whole Save
// and asks each row of the table. Pure; not for a thread that has to answer.
import { errorMessage } from "../../shared/error-message";
import type { RawJson } from "../../types/raw-json";
import type { AppState } from "../../types/scripts";
import type { AutoFacts, DueFacts, DueRow, Told } from "./entry";
import { DUE_TABLE } from "./table";

export type MadePlan = { readonly key: string; readonly answer: unknown };

/** What both requests go by. */
export type DueRequestFacts = {
  /** The Save's text: parsing it is work for the worker. */
  readonly text: string;
  readonly receivedAt: number;
  readonly now: number;
  readonly state: AppState;
  /** By Script id. */
  readonly autos: Readonly<Record<string, AutoFacts>>;
  readonly lastDoneAt: Readonly<Record<string, number>>;
};

export type ListRequest = DueRequestFacts & {
  readonly ask: "list";
  /** The plans made for this Save, by entry id. */
  readonly plans: Readonly<Record<string, MadePlan>>;
};

export type PlanRequest = DueRequestFacts & {
  readonly ask: "plan";
  readonly entryId: string;
};

/** What a row said, before what Runs did since the Save is put over it. */
export type RawEntry = {
  readonly id: string;
  /** null when the Save holds nothing of it. */
  readonly told: Told | null;
  /** Why the row could not be asked. */
  readonly error: string | null;
  /** The plan it still lacks; null when it has it or there can be none. */
  readonly lacksPlan: string | null;
};

const NO_AUTO: AutoFacts = { isOn: false, args: null, otherModes: [] };

const factsFor = (
  { receivedAt, now, state, autos, lastDoneAt }: DueRequestFacts,
  save: RawJson,
  { script }: DueRow
): DueFacts => ({
  save,
  receivedAt,
  now,
  state,
  auto: autos[script.id] ?? NO_AUTO,
  lastDoneAt: lastDoneAt[script.id] ?? null,
  plan: "failed",
});

const askRow = (
  row: DueRow,
  facts: DueFacts,
  made: MadePlan | undefined
): RawEntry => {
  try {
    const key = row.plan?.key(facts) ?? null;
    const has = key !== null && made?.key === key;
    const plan = key === null ? "failed" : has ? made.answer : "pending";
    return {
      id: row.id,
      told: row.due({ ...facts, plan }),
      error: null,
      lacksPlan: has ? null : key,
    };
  } catch (error) {
    // One that cannot be told leaves the others.
    return {
      id: row.id,
      told: null,
      error: errorMessage(error),
      lacksPlan: null,
    };
  }
};

export const workOutDueList = (
  request: ListRequest,
  table: readonly DueRow[] = DUE_TABLE
): RawEntry[] => {
  const save = JSON.parse(request.text) as RawJson;
  return table.map((row) =>
    askRow(row, factsFor(request, save, row), request.plans[row.id])
  );
};

/** The plan of one entry, with what it was made for. */
export const makePlan = (
  request: PlanRequest,
  table: readonly DueRow[] = DUE_TABLE
): MadePlan => {
  const row = table.find(({ id }) => id === request.entryId);
  const save = JSON.parse(request.text) as RawJson;
  const facts = row && factsFor(request, save, row);
  const key = facts ? (row.plan?.key(facts) ?? null) : null;
  if (!facts || key === null) {
    throw new Error(`nothing to plan for ${request.entryId}`);
  }
  let answer: unknown;
  try {
    answer = row.plan!.make(facts);
  } catch {
    answer = "failed";
  }
  return { key, answer };
};

export type DueRequest = ListRequest | PlanRequest;
export type DueAnswer = RawEntry[] | MadePlan;

export const answerDue = (request: DueRequest): DueAnswer =>
  request.ask === "list" ? workOutDueList(request) : makePlan(request);
