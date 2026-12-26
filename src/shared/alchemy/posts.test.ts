import { describe, expect, it } from "bun:test";
import type { AlchemyPost, SavedSigil } from "@/types/alchemy";
import { type PostsInput, planPosts, raisedSigils } from "./posts";
import { SIGILS } from "./sigils";

const CAULDRON = (cauldron: number): AlchemyPost => ({
  at: "cauldron",
  cauldron,
});
const LIQUID = (liquid: number): AlchemyPost => ({ at: "liquid", liquid });
const SIGIL = (sigil: number): AlchemyPost => ({ at: "sigil", sigil });

/** All Sigils at the highest tier but those named. */
const sigils = (
  named: Record<number, { tier: number | null; charge: number | null }> = {}
): SavedSigil[] =>
  SIGILS.map((_, i) => ({
    tier: 4,
    charge: 0,
    opened: [true, true, true, true, true],
    ...named[i],
  }));
/** To tier 2: 1,000 missing on Sigil 5, 2,000 on 0 and 3,000 on 3. */
const THREE = sigils({
  5: { tier: 1, charge: 129_000 },
  0: { tier: 1, charge: 48_000 },
  3: { tier: 1, charge: 87_000 },
});

const DONE = { done: true, places: 2 };
const FULL = { open: true, places: 2, short: false, holdsDay: true };

const input = (
  workers: [level: number | null, post: AlchemyPost | null][],
  more: Partial<PostsInput> = {}
): PostsInput => ({
  workers: workers.map(([level, post], character) => ({
    character,
    level,
    post,
  })),
  cauldrons: [DONE, DONE, DONE, DONE],
  liquids: [FULL, FULL, FULL, FULL],
  sigils: THREE,
  sigilsCharge: true,
  perCauldron: 1,
  ...more,
});

/** Where everybody is after the moves. */
const after = (from: PostsInput): (AlchemyPost | null)[] => {
  const posts = from.workers.map(({ post }) => post);
  for (const { character, to } of planPosts(from).moves) {
    posts[character] = to;
  }
  return posts;
};

const crew = (count: number, post: AlchemyPost = "none") =>
  Array.from({ length: count }, (_, i): [number, AlchemyPost] => [
    50 - i,
    post,
  ]);
const at = (posts: (AlchemyPost | null)[], post: AlchemyPost): number =>
  posts.filter((one) => JSON.stringify(one) === JSON.stringify(post)).length;

describe("the characters on Sigils", () => {
  it("stack up by four on the one nearest to its next tier", () => {
    const posts = after(input(crew(10)));
    expect([5, 0, 3].map((sigil) => at(posts, SIGIL(sigil)))).toEqual([
      4, 4, 2,
    ]);
  });

  it("move only where the plan differs", () => {
    const from = input([
      [50, SIGIL(0)],
      [49, SIGIL(5)],
      [48, SIGIL(3)],
      [47, SIGIL(5)],
      [46, SIGIL(5)],
    ]);
    // Four on 5 and one on 0: only the one on 3 moves.
    expect(planPosts(from).moves).toEqual([
      { character: 2, from: SIGIL(3), to: SIGIL(5) },
    ]);
  });

  it("stay when nothing is left to charge, and the 12th always", () => {
    expect(
      planPosts(input(crew(3, SIGIL(5)), { sigils: sigils() }))
    ).toMatchObject({ state: "nothingToDo", because: "allPlaced", moves: [] });
    const twelve = after(input(crew(12)));
    expect(twelve[11]).toBe("none");
  });

  it("pass over a tier that is not opened", () => {
    const closed = THREE.map((sigil, i) =>
      i === 5 ? { ...sigil, opened: [true, true, false, false, false] } : sigil
    );
    expect(after(input(crew(1), { sigils: closed }))).toEqual([SIGIL(0)]);
  });
});

describe("the Sigils once the fourth tab was open", () => {
  it("are raised as far as their charge goes", () => {
    const raised = raisedSigils(sigils({ 0: { tier: -1, charge: 102 } }));
    // 2 is taken off for tier 0, and tier 1 takes 100.
    expect(raised[0]).toMatchObject({ tier: 1, charge: 100 });
  });

  it("open the next one", () => {
    const start = sigils({
      0: { tier: -1, charge: 5 },
      1: { tier: -1, charge: 0 },
    }).map((sigil, i) =>
      i === 1 ? { ...sigil, opened: [false, true, true, true, true] } : sigil
    );
    expect(raisedSigils(start)[1]!.opened[0]).toBe(true);
    // 3 missing to the second, 97 to the first's next tier
    expect(after(input(crew(1), { sigils: start }))).toEqual([SIGIL(1)]);
  });
});

describe("the characters at cauldrons", () => {
  const brewing = (places: number | null = 2) => [
    DONE,
    { done: false, places },
    DONE,
    { done: false, places },
  ];

  it("are one each, those with the highest Alchemy level", () => {
    const posts = after(
      input(
        [
          [10, CAULDRON(1)],
          [90, SIGIL(5)],
          [80, CAULDRON(3)],
          [70, "none"],
        ],
        { cauldrons: brewing() }
      )
    );
    expect(posts).toEqual([SIGIL(5), CAULDRON(1), CAULDRON(3), SIGIL(5)]);
  });

  it("are as many as set, up to the places", () => {
    const posts = after(
      input(crew(6), { cauldrons: brewing(), perCauldron: 5 })
    );
    expect(at(posts, CAULDRON(1))).toBe(2);
    expect(at(posts, CAULDRON(3))).toBe(2);
    expect(at(posts, SIGIL(5))).toBe(2);
  });

  it("leave a cauldron that is done, and stay where that is not known", () => {
    const here = input(crew(1, CAULDRON(0)));
    expect(after(here)).toEqual([SIGIL(5)]);
    expect(
      after({
        ...here,
        cauldrons: [{ done: null, places: 2 }, DONE, DONE, DONE],
      })
    ).toEqual([CAULDRON(0)]);
  });
});

describe("the characters at liquids", () => {
  const short = (more = {}) => [
    FULL,
    { open: true, places: 2, short: true, holdsDay: false, ...more },
    FULL,
    FULL,
  ];

  it("are one more at each look while Particle upgrades lack it", () => {
    const first = after(
      input(crew(6, SIGIL(5)).slice(0, 4), { liquids: short() })
    );
    expect(first).toEqual([LIQUID(1), SIGIL(5), SIGIL(5), SIGIL(5)]);
    const second = after({
      ...input([]),
      workers: first.map((post, character) => ({
        character,
        level: 50 - character,
        post,
      })),
      liquids: short(),
    });
    expect(second.slice(0, 2)).toEqual([LIQUID(1), LIQUID(1)]);
    expect(at(second, LIQUID(1))).toBe(2);
  });

  it("stay until it holds a whole day's, then go back", () => {
    const there = crew(1, LIQUID(1));
    expect(after(input(there, { liquids: short({ short: false }) }))).toEqual([
      LIQUID(1),
    ]);
    expect(after(input(there))).toEqual([SIGIL(5)]);
  });
});

describe("without lab bonus 12", () => {
  it("nobody goes to a Sigil: they fill cauldrons and liquids", () => {
    const posts = after(
      input(crew(12), {
        sigilsCharge: false,
        cauldrons: [{ done: false, places: 2 }, DONE, DONE, DONE],
      })
    );
    expect(at(posts, CAULDRON(0))).toBe(2);
    expect([0, 1, 2, 3].map((liquid) => at(posts, LIQUID(liquid)))).toEqual([
      2, 2, 2, 2,
    ]);
    expect(at(posts, "none")).toBe(2);
    expect(planPosts(input([], { sigilsCharge: false }))).toMatchObject({
      because: "workersUnread",
    });
  });

  it("is not guessed: they stay, and the plan says so", () => {
    expect(planPosts(input(crew(3), { sigilsCharge: null }))).toMatchObject({
      state: "unknown",
      because: "labBonusUnread",
      moves: [],
    });
  });
});

describe("a character that cannot be moved now", () => {
  it("keeps its place, and that one counts as taken", () => {
    // One at a cauldron that is done would else go to Sigil 5 too.
    const workers: [number, AlchemyPost][] = [
      [50, CAULDRON(2)],
      [49, SIGIL(5)],
      [48, "none"],
    ];
    expect(after(input(workers))).toEqual([SIGIL(5), SIGIL(5), SIGIL(5)]);
    expect(after(input(workers, { stays: [0] }))).toEqual([
      CAULDRON(2),
      SIGIL(5),
      SIGIL(5),
    ]);
    const full = input([...crew(4, SIGIL(5)), [10, "none"]], { stays: [0] });
    expect(after(full)).toEqual([
      SIGIL(5),
      SIGIL(5),
      SIGIL(5),
      SIGIL(5),
      SIGIL(0),
    ]);
  });
});

describe("a place that is needed", () => {
  it("is left by one who has nothing better to do", () => {
    // Two idle ones fill the cauldron, and the best is not among them.
    const posts = after(
      input(
        [
          [90, "none"],
          [10, CAULDRON(0)],
          [9, CAULDRON(0)],
        ],
        {
          cauldrons: [{ done: false, places: 2 }, DONE, DONE, DONE],
          sigils: sigils(),
        }
      )
    );
    expect(posts).toEqual([CAULDRON(0), CAULDRON(0), "none"]);
  });

  it("is not taken from one whose post cannot be read", () => {
    expect(
      after(
        input([
          [90, null],
          [10, "none"],
        ])
      )
    ).toEqual([null, SIGIL(5)]);
  });
});
