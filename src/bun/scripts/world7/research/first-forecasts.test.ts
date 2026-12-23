// The first forecast of a Research session, kept on disk (#421).
import { afterAll, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeptForecast } from "@/shared/research/forecast";
import { createFirstForecasts } from "./first-forecasts";

const root = mkdtempSync(join(tmpdir(), "research-forecasts-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let dirs = 0;
const freshDir = (): string => join(root, "app", `f${dirs++}`);

const forecast = (gain: number): KeptForecast => ({
  savedAt: 1_700_000_000_000,
  days: [
    { planned: 0, untouched: 0 },
    { planned: 130, untouched: 100 },
  ],
  rateBack: 0,
  totalAhead: 0,
  perHourNow: 4,
  gain,
  proven: true,
  missing: ["jelly7"],
});

describe("the first forecast of a session", () => {
  it("is kept, and a later one does not replace it", () => {
    const dir = freshDir();
    const forecasts = createFirstForecasts({ dir });
    expect(forecasts.read("a")).toBeNull();
    expect(forecasts.keep("a", forecast(0.3))).toBe(true);
    expect(forecasts.keep("a", forecast(0.5))).toBe(false);
    // As after a restart of the app.
    expect(createFirstForecasts({ dir }).read("a")).toEqual(forecast(0.3));
  });

  it("is each session's own", () => {
    const forecasts = createFirstForecasts({ dir: freshDir() });
    forecasts.keep("a", forecast(0.3));
    forecasts.keep("b", forecast(0.5));
    expect(forecasts.read("b")?.gain).toBe(0.5);
  });

  it("is dropped with the oldest sessions", () => {
    const dir = freshDir();
    const forecasts = createFirstForecasts({ dir, keep: 2 });
    for (const id of ["a", "b", "c"]) {
      forecasts.keep(id, forecast(0.3));
    }
    expect(readdirSync(dir)).toHaveLength(2);
    expect(forecasts.read("c")).not.toBeNull();
  });

  it("is kept for a plain session id only, never for a path", () => {
    const dir = freshDir();
    const forecasts = createFirstForecasts({ dir });
    expect(() => forecasts.keep("../out", forecast(0.3))).toThrow(
      "not a session id"
    );
    expect(forecasts.read("../out")).toBeNull();
    expect(existsSync(dir)).toBe(false);
  });
});
