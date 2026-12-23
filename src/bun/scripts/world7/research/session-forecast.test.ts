// The first forecast of a Research session, made beside the Run (#420, #421).
import { expect, it } from "bun:test";
import type {
  ForecastInput,
  KeptForecast,
  ResearchForecast,
} from "@/shared/research/forecast";
import type { PlanAnswer, PlanJobInput } from "@/shared/research/plan";
import { KNOWN, MULTIPLIER } from "@/shared/research/testing/known-account";
import { firstForecastOf } from "./session-forecast";

const FORECAST: ResearchForecast = {
  days: [{ planned: 0, leftAlone: 0 }],
  rateBack: 3,
  totalAhead: 9,
  gain: 0.3,
  proven: true,
  missing: [],
};
const INPUT: PlanJobInput = {
  account: KNOWN,
  multiplier: MULTIPLIER,
  additiveMeasured: true,
  shapes: [],
  leftToPlayer: { lenses: true, shapes: false },
};
const ANSWER = { shapes: { squares: KNOWN.squares } } as unknown as PlanAnswer;

const session = (
  ask = (_: ForecastInput): Promise<ResearchForecast> =>
    Promise.resolve(FORECAST)
) => {
  const kept = new Map<string, KeptForecast>();
  const asked: ForecastInput[] = [];
  const told: ResearchForecast[] = [];
  const lines: string[] = [];
  const run = () =>
    firstForecastOf({
      sessionId: "a",
      store: {
        read: (id) => kept.get(id) ?? null,
        keep: (id, forecast) => {
          kept.set(id, forecast);
          return true;
        },
      },
      ask: (input) => {
        asked.push(input);
        return ask(input);
      },
      onKept: (forecast) => told.push(forecast),
      log: (_, line) => lines.push(line),
    });
  return { run, kept, asked, told, lines };
};

it("is made from the first plan of the session only, over all its Runs", async () => {
  const { run, kept, asked, told } = session();
  const first = run();
  first.onPlan(INPUT, ANSWER, 5);
  first.onPlan(INPUT, ANSWER, 6);
  await first.settled();
  const later = run();
  later.onPlan(INPUT, ANSWER, 7);
  await later.settled();
  expect(asked).toHaveLength(1);
  // The Lenses are the player's, so none is planned to move.
  expect(asked[0]).toMatchObject({ lensesStay: true, additiveMeasured: true });
  expect(kept.get("a")).toEqual({ ...FORECAST, savedAt: 5 });
  expect(told).toEqual([FORECAST]);
});

it("never fails the Run, and the next one tries again", async () => {
  let fails = true;
  const { run, kept, lines } = session(() =>
    fails ? Promise.reject(new Error("no worker")) : Promise.resolve(FORECAST)
  );
  const first = run();
  first.onPlan(INPUT, ANSWER, 5);
  await first.settled();
  expect(lines).toEqual(["no 30-day forecast was kept: no worker"]);
  fails = false;
  const next = run();
  next.onPlan(INPUT, ANSWER, 6);
  await next.settled();
  expect(kept.size).toBe(1);
});
