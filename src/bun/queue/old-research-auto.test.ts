// A data folder from before Research lost its Auto (#786, ADR 0113): an entry
// of it among the kept Autos starts nothing, and the app starts as ever. The
// Queue engine, what keeps the Autos and the Research Script are the real ones.

import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QueueNote } from "../../shared/queue-note";
import type { Game } from "../game/game";
import { openGameRun } from "../game/game-run";
import { createQueueEngine } from "./engine";
import { createKeptAutos, KEPT_AUTOS_FILE } from "./kept-autos";
import { takeOwnerMark } from "./owner-mark";

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { allScripts } = await import("../scripts/index");

const RESEARCH = "world7.research.research";
const MINEHEAD = "world7.minehead.minehead";
const entry = (scriptId: string, itemId: string, isOn: boolean) => ({
  scriptId,
  itemId,
  args: ["auto", { lenses: true }],
  isOn,
});

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "old-research-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test.each([true, false])(
  "an old entry of Research Auto, on: %p, is never started, and the other Autos come back",
  async (isOn) => {
    const file = join(dir, KEPT_AUTOS_FILE);
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        isPaused: false,
        autos: [
          entry(RESEARCH, "item-1", isOn),
          entry(MINEHEAD, "item-2", true),
        ],
      })
    );
    const ran: string[] = [];
    const notes: (QueueNote | null)[] = [];
    const mark = takeOwnerMark(dir);
    const kept = createKeptAutos({
      file,
      mark,
      publishNote: (note) => notes.push(note),
      log: () => {},
    });
    const engine = createQueueEngine({
      openRun: (run, options) =>
        openGameRun(
          { create: () => ({}) as Game, cancel: () => {} },
          run,
          options
        ),
      openProbeRun: () => {
        throw new Error("no Probes in this test");
      },
      emit: kept.keep,
      addNotice: () => {},
      isBlocked: () => false,
      transcript: { begin: () => {}, end: () => {} },
    });
    engine.registerScripts(
      allScripts
        .filter(({ id }) => id === RESEARCH || id === MINEHEAD)
        .map((script) => ({
          ...script,
          run: async () => {
            ran.push(script.id);
          },
        }))
    );

    kept.bringBack(engine);
    expect(engine.get().queue.map(({ scriptId }) => scriptId)).toEqual([
      MINEHEAD,
    ]);
    engine.releaseReturned();
    await Bun.sleep(15);
    expect(ran).toEqual([MINEHEAD]);
    expect(engine.get().queue.map(({ scriptId }) => scriptId)).not.toContain(
      RESEARCH
    );
    // Nothing is wrong that the player would have to hear of.
    expect(notes).toEqual([]);

    // It stays in the file as it was, for a build that knows it, and the next
    // start leaves it out in the same way.
    const { autos } = JSON.parse(readFileSync(file, "utf8")) as {
      autos: { scriptId: string; isOn: boolean }[];
    };
    expect(autos.find(({ scriptId }) => scriptId === RESEARCH)!.isOn).toBe(
      isOn
    );

    kept.stop();
    engine.stopAll();
    if (mark.isOwner) {
      mark.release();
    }
  }
);
