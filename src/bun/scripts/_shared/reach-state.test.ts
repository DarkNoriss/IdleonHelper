import { describe, expect, test } from "bun:test";
import { reachState } from "./reach-state";
import { createFakeGame } from "./testing/fake-game";

const SWITCH = { x: 10, y: 20 };
type Side = "on" | "off" | "sliding";

/** A switch as `seen` shows it, with the clicks so far and the time since the
 *  last of them. Only `wait` moves the clock. */
const run = async (
  seen: (clicks: number, sinceMs: number) => Side | null,
  options: { maxClicks?: number; from?: Side } = {}
) => {
  const fake = createFakeGame();
  let clock = 0;
  let clickedAt = 0;
  let clicks = 0;
  const result = await reachState(
    {
      game: {
        ...fake.game,
        click: async (point) => {
          clicks++;
          clickedAt = clock;
          await fake.game.click(point);
        },
      },
      now: () => clock,
      wait: async (ms) => {
        clock += ms;
      },
    },
    {
      read: async () => seen(clicks, clock - clickedAt),
      isThere: (side) => side === "on",
      click: SWITCH,
      ...options,
    }
  );
  return { result, clicks, clock };
};

describe("reachState", () => {
  test("it is there already: nothing is clicked", async () => {
    const { result, clicks } = await run(() => "on");
    expect(result).toEqual({ answer: "there", state: "on", clicks: 0 });
    expect(clicks).toBe(0);
  });

  test("one click, and its change is waited for", async () => {
    const { result } = await run((clicks, ms) =>
      clicks === 1 && ms >= 1000 ? "on" : "off"
    );
    expect(result).toEqual({ answer: "there", state: "on", clicks: 1 });
  });

  test("a change that comes late is waited for, not clicked away", async () => {
    const { result } = await run((clicks, ms) =>
      clicks === 1 && ms >= 3000 ? "on" : "off"
    );
    expect(result).toEqual({ answer: "there", state: "on", clicks: 1 });
  });

  test("a lost click is sent again", async () => {
    const { result } = await run((clicks) => (clicks === 2 ? "on" : "off"));
    expect(result).toEqual({ answer: "there", state: "on", clicks: 2 });
  });

  test("still as before at the limit", async () => {
    const { result } = await run(() => "off");
    expect(result).toEqual({ answer: "unchanged", state: "off", clicks: 3 });
    const once = await run(() => "off", { maxClicks: 1 });
    expect(once.result).toMatchObject({ answer: "unchanged", clicks: 1 });
  });

  test("a state that cannot be read is not clicked on", async () => {
    const { result, clock } = await run(() => null);
    expect(result).toEqual({ answer: "unknown", state: null, clicks: 0 });
    expect(clock).toBeGreaterThanOrEqual(1500);
  });

  test("with a state to click on, no other one is clicked on", async () => {
    const { result } = await run(() => "sliding", { from: "off" });
    expect(result).toEqual({ answer: "unknown", state: "sliding", clicks: 0 });
    const same = await run((clicks) => (clicks === 0 ? "off" : "on"), {
      from: "off",
    });
    expect(same.result).toMatchObject({ answer: "there", clicks: 1 });
  });

  test("a switch that slides at the first look is waited for", async () => {
    const { result } = await run((clicks, ms) =>
      clicks === 0 ? (ms < 500 ? null : "off") : "on"
    );
    expect(result).toEqual({ answer: "there", state: "on", clicks: 1 });
  });

  test("unreadable after the click: cannot be told, and no second click", async () => {
    const { result } = await run((clicks) => (clicks === 0 ? "off" : null));
    expect(result).toEqual({ answer: "unknown", state: null, clicks: 1 });
  });

  test("another state than before and than wanted gets no second click", async () => {
    const { result } = await run((clicks) =>
      clicks === 0 ? "off" : "sliding"
    );
    expect(result).toEqual({ answer: "unknown", state: "sliding", clicks: 1 });
  });
});
