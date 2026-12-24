// The numbers on Cogs read on real Frames. They need the published backend
// (`bun run build:backend`) and are skipped without it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { constructionCogs } from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  isPrinted,
  isSmallCog,
  isSmallCogKnown,
  lettersOf,
  spareNumber,
} from "./cog-numbers";

const { cogs } = constructionCogs(sampleConstruction());
/** The first page of Spare places. */
const PAGE_1 = Array.from({ length: 15 }, (_, i) => 108 + i);

test("a number ends at its right edge, letter by letter", () => {
  expect(lettersOf("13.7K", 40)).toEqual([
    { letter: "1", x: 7 },
    { letter: "3", x: 13 },
    { letter: ".", x: 21 },
    { letter: "7", x: 25 },
    { letter: "K", x: 33 },
  ]);
});

describe.skipIf(!hasBackend())("on real Frames", () => {
  let backend: TestBackend;
  beforeAll(async () => {
    backend = await startTestBackend();
  });
  afterAll(async () => {
    await backend.stop();
  });
  const on = (frame: string) =>
    createFrameGame(
      backend,
      join(import.meta.dirname, "frames", `${frame}.png`)
    );

  test.each([
    ["cogs-display-build", "buildRate"],
    ["cogs-display-flaggy", "flaggyRate"],
    ["cogs-display-exp", "exp"],
  ] as const)(
    "%s: each Cog shows its own number, and no other",
    async (frame, mode) => {
      const game = on(frame);
      for (const place of PAGE_1) {
        const number = spareNumber(cogs[place]!, mode);
        expect([place, await isPrinted(game, place, number)]).toEqual([
          place,
          true,
        ]);
        for (const other of [number.slice(1), `1${number}`, "33.7K", "8%"]) {
          if (other !== "" && other !== number) {
            expect([place, other, await isPrinted(game, place, other)]).toEqual(
              [place, other, false]
            );
          }
        }
      }
    }
  );

  test("no number reads where none is printed, or another rate is", async () => {
    expect(await isPrinted(on("cogs-page-1"), 108, "133K")).toBe(false);
    expect(await isPrinted(on("cogs-display-exp"), 108, "133K")).toBe(false);
  });

  test("Small cogs, each told from every other kind", async () => {
    const small = cogs.flatMap((cog, place) =>
      cog?.small && isSmallCogKnown(cog) && place < 198 ? [{ cog, place }] : []
    );
    expect(new Set(small.map(({ cog }) => cog.name)).size).toBe(11);
    for (const { cog, place } of small) {
      const game = on(`cogs-left-page-${Math.floor((place - 108) / 15) + 1}`);
      for (const other of small) {
        expect([
          place,
          other.cog.name,
          await isSmallCog(game, place, other.cog),
        ]).toEqual([place, other.cog.name, other.cog.name === cog.name]);
      }
    }
  });
});
