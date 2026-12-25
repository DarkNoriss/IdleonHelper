// The proof of one page of Cogs (ADR 0081), on real Frames. They need the
// published backend (`bun run build:backend`) and are skipped without it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  constructionCogs,
  type RuleCog,
} from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import type { Game } from "../../../game/game";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { isSmallCogKnown, type NumberMode } from "./cog-numbers";
import { findPageDoubt, type Goer } from "./page-proof";

const { cogs } = constructionCogs(sampleConstruction());
const goersOf = (places: readonly number[]): Goer[] =>
  places.map((place) => ({ place, cog: cogs[place]! }));
const PAGE_1 = goersOf(Array.from({ length: 15 }, (_, i) => 108 + i));

/** The page number, and first that the Cogs tab is open; by their widths. */
const SLOT_READS: Readonly<Record<number, string>> = { 44: "tab", 16: "page" };
const PAGE_READ = ["tab", "page"];

describe.skipIf(!hasBackend())("on real Frames", () => {
  let backend: TestBackend;
  beforeAll(async () => {
    backend = await startTestBackend();
  });
  afterAll(async () => {
    await backend.stop();
  });

  /** The game shows these Frames, one a read, and then the last one. */
  const prove = async (
    frames: readonly string[],
    goers: readonly Goer[],
    mode: NumberMode = "buildRate",
    /** The hash of the Frame of each read; each its own unless said. */
    hashOf: (read: number) => string = String,
    /** What the game shows from a click on, whichever it is. */
    afterClick?: string
  ) => {
    let clock = 0;
    let clicks = 0;
    const reads: string[] = [];
    const next = (op: string): Game => {
      const frame =
        clicks > 0 && afterClick !== undefined
          ? afterClick
          : frames[Math.min(reads.length, frames.length - 1)]!;
      reads.push(op);
      return createFrameGame(
        backend,
        join(import.meta.dirname, "frames", `${frame}.png`)
      );
    };
    const doubt = await findPageDoubt(
      {
        game: {
          ...createFakeGame().game,
          click: async () => {
            clicks++;
          },
          readSlots: async (request) => ({
            ...(await next(
              SLOT_READS[request.region.width] ?? "pictures"
            ).readSlots(request)),
            frame: hashOf(reads.length),
          }),
          readTexts: async (request) => ({
            ...(await next("letters").readTexts(request)),
            frame: hashOf(reads.length),
          }),
        },
        now: () => clock,
        wait: async (ms) => {
          clock += ms;
        },
        log: () => {},
        closeMessage: async () => {},
        closePanels: async () => {},
      },
      mode,
      goers
    );
    return { doubt, reads, clock, clicks };
  };

  test.each([
    ["cogs-display-build", "buildRate"],
    ["cogs-display-flaggy", "flaggyRate"],
    ["cogs-display-exp", "exp"],
  ] as const)(
    "%s: a page of 15 Cogs takes 3 Frames, and its number 2 more",
    async (frame, mode) => {
      const { doubt, reads } = await prove([frame], PAGE_1, mode);
      expect(doubt).toBeNull();
      expect(reads).toEqual(["letters", "pictures", "letters", ...PAGE_READ]);
    }
  );

  test("another page than the one of the list, with the same Cogs on it", async () => {
    const elsewhere = PAGE_1.map(({ place, cog }) => ({
      place: place + 15,
      cog,
    }));
    // All of them hold on page 1, which shows until a click on its arrow.
    const { doubt, clicks } = await prove(
      ["cogs-display-build"],
      elsewhere,
      "buildRate",
      String,
      "cogs-tight-page-2"
    );
    expect(clicks).toBe(1);
    expect(doubt).toContain("the Cog on page 2, place 1 does not show");
  });

  test("two Cogs whose numbers are swapped", async () => {
    const swapped = PAGE_1.with(3, { ...PAGE_1[3]!, cog: PAGE_1[4]!.cog }).with(
      4,
      { ...PAGE_1[4]!, cog: PAGE_1[3]!.cog }
    );
    const { doubt, clock } = await prove(["cogs-display-build"], swapped);
    expect(doubt).toContain("the Cog on page 1, place 4 does not show");
    expect(clock).toBe(2000);
  });

  test("one Cog of a full page whose number differs", async () => {
    const { place, cog } = PAGE_1[14]!;
    const other: RuleCog = {
      ...cog,
      own: { ...cog.own, buildRate: cog.own.buildRate + 1000 },
    };
    const { doubt } = await prove(
      ["cogs-display-build"],
      PAGE_1.with(14, { place, cog: other })
    );
    expect(doubt).toContain("the Cog on page 1, place 15 does not show");
  });

  test("a number that holds on the first letter Frame but not on the second", async () => {
    const { doubt } = await prove(
      ["cogs-display-build", "cogs-display-build", "cogs-display-flaggy"],
      PAGE_1
    );
    expect(doubt).toContain("does not show");
  });

  test("a page that is drawn late is proven once it stands", async () => {
    const { doubt, reads } = await prove(
      ["cogs-page-1", "cogs-display-build"],
      PAGE_1
    );
    expect(doubt).toBeNull();
    // From the start again after the first read.
    expect(reads).toEqual([
      "letters",
      ...PAGE_READ,
      "letters",
      "pictures",
      "letters",
      ...PAGE_READ,
    ]);
  });

  test("the same picture twice is not a second look", async () => {
    // The game stood still for three letter Frames.
    const late = await prove(
      ["cogs-display-build"],
      PAGE_1,
      "buildRate",
      (read) => (read <= 4 ? "still" : String(read))
    );
    expect(late.doubt).toBeNull();
    expect(late.reads.filter((op) => op === "letters")).toHaveLength(4);
    const still = await prove(
      ["cogs-display-build"],
      PAGE_1,
      "buildRate",
      () => "still"
    );
    expect(still.doubt).toContain("stands still");
    expect(still.clock).toBeLessThanOrEqual(2100);
  });

  test("another kind of Cog by its picture", async () => {
    const jewel: RuleCog = { ...PAGE_1[5]!.cog, kind: "jewel" };
    const { doubt } = await prove(
      ["cogs-display-build"],
      PAGE_1.with(5, { place: 113, cog: jewel })
    );
    expect(doubt).toBe(
      "the picture on page 1, place 6 is not that of the Cog in the Save"
    );
  });

  test("a Small cog by its picture alone, on two Frames", async () => {
    const small = goersOf(
      cogs.flatMap((cog, place) =>
        place >= 168 && place < 183 && cog?.small && isSmallCogKnown(cog)
          ? [place]
          : []
      )
    );
    expect(small.length).toBeGreaterThan(1);
    const proven = await prove(["cogs-left-page-5"], small);
    expect(proven.doubt).toBeNull();
    expect(proven.reads).toEqual(["pictures", "pictures", ...PAGE_READ]);
    const still = await prove(
      ["cogs-left-page-5"],
      small,
      "buildRate",
      () => "still"
    );
    expect(still.doubt).toContain("stands still");

    const other = cogs.find(
      (cog) =>
        cog?.small && isSmallCogKnown(cog) && cog.name !== small[0]!.cog.name
    )!;
    expect(
      (
        await prove(
          ["cogs-left-page-5"],
          small.with(0, { place: small[0]!.place, cog: other })
        )
      ).doubt
    ).toMatch(
      /^the Small cog on page 5, place \d+ is not the one in the Save$/
    );
  });
});
