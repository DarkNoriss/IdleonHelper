import { describe, expect, test } from "bun:test";
import { createCancellationToken } from "../utils/cancellation-token";
import { openGameRun } from "./game-run";
import type { Recording } from "./recording";
import { createReplayAdapter, createReplayGame } from "./replay-game";

const codex = { image: "ui/codex" };
const hit = { point: { x: 10, y: 20 }, score: 0.97 };

describe("replay Game: looks", () => {
  test("a look the Recording saw returns its Sightings", async () => {
    const recording: Recording = {
      version: 1,
      steps: [
        {
          frame: "frames/000.png",
          looks: [{ op: "look", target: codex, sightings: [hit] }],
        },
      ],
    };
    const { game } = createReplayGame(recording);

    expect(await game.look(codex)).toEqual([hit]);
  });

  test("a look the Recording never saw fails, naming the Target and step", async () => {
    const recording: Recording = {
      version: 1,
      steps: [{ looks: [{ op: "look", target: codex, sightings: [hit] }] }],
    };
    const { game } = createReplayGame(recording);

    await expect(game.look({ image: "ui/map" })).rejects.toThrow(
      /step 0.*ui\/map/
    );
    // The same image with another threshold is a different Target.
    await expect(game.look({ ...codex, threshold: 0.99 })).rejects.toThrow(
      /step 0.*ui\/codex/
    );
  });
});

describe("replay Game: input", () => {
  test("each input is kept in order and moves to the next Frame", async () => {
    const recording: Recording = {
      version: 1,
      steps: [
        {
          frame: "frames/000.png",
          looks: [{ op: "look", target: codex, sightings: [] }],
          input: { op: "key", key: 67 },
        },
        {
          frame: "frames/001.png",
          looks: [{ op: "look", target: codex, sightings: [hit] }],
          input: { op: "click", point: hit.point },
        },
        { frame: "frames/002.png", looks: [] },
      ],
    };
    const replay = createReplayGame(recording);
    const { game } = replay;

    expect(await game.look(codex)).toEqual([]);
    await game.key(67);
    expect(replay.frame()).toBe("frames/001.png");
    expect(await game.look(codex)).toEqual([hit]);
    await game.click(hit.point, { holdTime: 300 });
    await game.drag({ x: 1, y: 2 }, { x: 3, y: 4 });

    expect(replay.input).toEqual([
      { op: "key", key: 67 },
      { op: "click", point: hit.point, options: { holdTime: 300 } },
      { op: "drag", start: { x: 1, y: 2 }, end: { x: 3, y: 4 } },
    ]);
    expect(replay.step()).toBe(3);
  });
});

describe("replay Game: more looks", () => {
  test("named Targets get Sightings by the same names", async () => {
    const targets = { codex, map: { image: "ui/map" } };
    const { game } = createReplayGame({
      version: 1,
      steps: [
        {
          looks: [
            {
              op: "waitFor",
              targets,
              sightings: { codex: [hit], map: [] },
            },
          ],
        },
      ],
    });

    expect(await game.waitFor(targets)).toEqual({ codex: [hit], map: [] });
    // A look is not a waitFor.
    await expect(game.look(targets)).rejects.toThrow(
      /step 0 has no recorded look/
    );
  });

  test("a look repeated on one Frame plays its recorded answers, then keeps the last", async () => {
    const { game } = createReplayGame({
      version: 1,
      steps: [
        {
          looks: [
            { op: "look", target: codex, sightings: [] },
            { op: "look", target: codex, sightings: [hit] },
          ],
        },
      ],
    });

    expect(await game.look(codex)).toEqual([]);
    expect(await game.look(codex)).toEqual([hit]);
    expect(await game.look(codex)).toEqual([hit]);
  });

  test("a look past the last step fails, naming the step", async () => {
    const { game } = createReplayGame({
      version: 1,
      steps: [{ looks: [], input: { op: "key", key: 1 } }],
    });

    await game.key(1);

    await expect(game.look(codex)).rejects.toThrow(
      /step 1 .*ui\/codex.*has 1 steps/
    );
  });

  test("classify and snapshot answer from the Recording", async () => {
    const request = {
      regions: [{ x: 0, y: 0, width: 10, height: 10 }],
      templates: ["sushi/a"],
      matcher: {
        kind: "hsv" as const,
        lower: { h: 0, s: 0, v: 0 },
        upper: { h: 1, s: 1, v: 1 },
      },
    };
    const result = [{ image: "a", score: 0.9, nonZeroPixels: 12 }];
    const { game } = createReplayGame({
      version: 1,
      steps: [
        {
          looks: [
            { op: "classify", request, result },
            { op: "snapshot", path: "frames/000.png" },
          ],
        },
      ],
    });

    expect(await game.classify(request)).toEqual(result);
    expect(await game.snapshot()).toEqual({ path: "frames/000.png" });
    await expect(game.snapshot({ matcher: request.matcher })).rejects.toThrow(
      /step 0 has no recorded snapshot/
    );
  });
});

describe("replay Game: clickWhenSeen", () => {
  test("clicks the first Sighting of the wait and records it as a click", async () => {
    const replay = createReplayGame({
      version: 1,
      steps: [
        {
          looks: [{ op: "waitFor", target: codex, sightings: [hit] }],
          input: { op: "click", point: hit.point },
        },
        { looks: [{ op: "waitFor", target: codex, sightings: [] }] },
      ],
    });

    expect(
      await replay.game.clickWhenSeen(codex, { click: { holdTime: 300 } })
    ).toEqual(hit);
    expect(await replay.game.clickWhenSeen(codex)).toBeNull();
    expect(replay.input).toEqual([
      { op: "click", point: hit.point, options: { holdTime: 300 } },
    ]);
  });
});

describe("replay Game: Runs", () => {
  test("a cancelled Run's Game throws", async () => {
    const token = createCancellationToken();
    const { game } = createReplayGame(
      { version: 1, steps: [{ looks: [] }] },
      { token }
    );
    token.cancel();

    await expect(game.click({ x: 1, y: 1 })).rejects.toThrow(/cancelled/);
  });

  test("the replay adapter opens Runs that replay from the first step", async () => {
    const adapter = createReplayAdapter({
      version: 1,
      steps: [{ looks: [{ op: "look", target: codex, sightings: [hit] }] }],
    });

    const run = openGameRun(adapter);
    await run.game.click(hit.point);
    const second = openGameRun(adapter);

    expect(await second.game.look(codex)).toEqual([hit]);
    expect(adapter.latest()?.input).toEqual([]);
  });
});
