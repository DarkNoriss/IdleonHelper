// The numbers on Cogs read on real Frames. They need the published backend
// (`bun run build:backend`) and are skipped without it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { constructionCogs } from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import type { Game } from "../../../game/game";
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
  expect(lettersOf("13.7K", 40, -1)).toEqual([
    { letter: "1", x: 11 },
    { letter: "3", x: 16 },
    { letter: ".", x: 23 },
    { letter: "7", x: 26 },
    { letter: "K", x: 33 },
  ]);
});

/** The build rates on `cogs-tight-page-N`, by a Save of the same hour; a dash
 *  for a Small cog and for none. */
const TIGHT = [
  "133K 55K 104K 33.6K 13.7K 54.4K 110K 67.4K 72.1K 180K 46.2K 63.8K 129K 114K 85.1K",
  "155K 14.6K 96.8K 88.9K 73.5K 25.2K 79.6K 100K 26K 51.8K 127K 75.3K 63.4K 92.1K 38.4K",
  "46.5K 83K 83.2K 84.3K 148K 58.6K 70.1K 63.6K 172K 49.7K 58.2K 69K 59.5K 28.6K 114K",
  "80.7K 92K 47K 14.3K 130K 85.6K 58.2K 107K 80.9K - - - - - -",
  "- - - - - - - - - 67K 20.5K 91K 98.6K 157K 64.5K",
  "- - - - 112K 102K 86.5K 15.3K 90K 80.7K - - - - 44.6K",
  "105K 131K 124K 197K 80.5K 43.1K - - - - 120K 13.8K 79.1K 164K 131K",
  "23.8K - - - - - - - - - - - - - -",
].map((page) => page.split(" "));

/** Each is only a part of the number, or one more letter. */
const notQuite = (number: string): string[] =>
  [
    number.slice(1),
    number.slice(-2),
    number.slice(-1),
    `1${number}`,
    `8${number}`,
    number.replace(".", ""),
  ].filter((other) => other !== "" && other !== number);

describe.skipIf(!hasBackend())("on real Frames", () => {
  let backend: TestBackend;
  beforeAll(async () => {
    backend = await startTestBackend();
  });
  afterAll(async () => {
    await backend.stop();
  });
  /** The same letter is read for many numbers: once is enough. */
  const on = (frame: string): Pick<Game, "readText" | "readSlots"> => {
    const game = createFrameGame(
      backend,
      join(import.meta.dirname, "frames", `${frame}.png`)
    );
    const read = new Map<string, ReturnType<Game["readText"]>>();
    return {
      readSlots: (request) => game.readSlots(request),
      readText: (request) => {
        const key = JSON.stringify(request.region);
        const text = read.get(key) ?? game.readText(request);
        read.set(key, text);
        return text;
      },
    };
  };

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
        for (const other of [...notQuite(number), "33.7K", "8%"]) {
          if (other !== number) {
            expect([place, other, await isPrinted(game, place, other)]).toEqual(
              [place, other, false]
            );
          }
        }
      }
    }
  );

  test.each(TIGHT.map((numbers, i) => [i + 1, numbers] as const))(
    "with the letters a pixel closer, page %i: each Cog's own number, and no other",
    async (page, numbers) => {
      const game = on(`cogs-tight-page-${page}`);
      const printed = numbers.filter((number) => number !== "-");
      for (const [k, own] of numbers.entries()) {
        const place = 108 + 15 * (page - 1) + k;
        // Another Cog's: the next one's on the page.
        const next = printed[(printed.indexOf(own) + 1) % printed.length]!;
        const tried = own === "-" ? [next] : [own, ...notQuite(own), next];
        const read: string[] = [];
        for (const number of new Set(tried)) {
          if (await isPrinted(game, place, number)) {
            read.push(number);
          }
        }
        expect([place, read]).toEqual([place, own === "-" ? [] : [own]]);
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
