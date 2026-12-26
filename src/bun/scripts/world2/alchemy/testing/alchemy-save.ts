/** A Save with what the Particle upgrades are planned from, all of it made up
 *  and with no discount on any Bubble. */
import type { AlchemyPost, SavedSigil } from "../../../../../types/alchemy";
import type { RawJson } from "../../../../../types/raw-json";

const list = (length: number, values: Record<number, unknown> = {}) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

export type SimLiquidLevels = Record<
  "cap" | "rate",
  { level: number; progress: number }
>;

/** One cauldron: the progress that waits, and its Boosts. How many Bubbles are
 *  found is in the levels of the Bubbles. */
export type SimCauldron = Record<
  "speed" | "luck" | "cost" | "extra",
  { level: number; progress: number }
> & { progress: number };

export type SavedAccount = {
  /** By `flatIndex`. */
  levels: Record<number, number>;
  left?: number | null;
  boron?: number | null;
  particles?: number;
  liquids?: number[];
  tags?: number;
  tagsBought?: number;
  /** What the storage holds, by the game's own item name. */
  storage?: Record<string, number>;
  /** Where each character works, by its place. */
  posts?: (AlchemyPost | null)[];
  sigils?: Pick<SavedSigil, "charge" | "tier">[];
  /** By the place in `VIALS`. */
  vials?: Record<number, number>;
  fragments?: number;
  /** By `flatIndex`. */
  prismatic?: number[];
  /** The level and the stored progress of each liquid's Cap and Rate. */
  liquidLevels?: SimLiquidLevels[];
  cauldrons?: SimCauldron[];
  /** Pay 2 Win levels as the Save has them: cauldrons, liquids, Vials, the
   *  player. */
  paid?: number[][];
  /** Of the character being played. */
  coins?: number;
  /** The game's clock and what is left to the daily reset, in seconds. */
  clock?: { time: number; toReset: number };
  /** Level of the Equinox upgrade; the Save does not say it without. */
  equinox?: number;
  /** Whether the Save proves lab bonus 12 on. */
  isLabBonusOn?: boolean;
  builtAt: number;
};

const jobOf = (post: AlchemyPost | null, slot: number): number | string =>
  post === null
    ? "?"
    : post === "none"
      ? -1
      : post.at === "cauldron"
        ? post.cauldron
        : post.at === "liquid"
          ? 4 + post.liquid
          : 100 + post.sigil + slot / 10;

/** A line of characters in the Lab that reaches bonus 12. */
const LAB_LINE = [140, 290, 240, 340, 340, 380];

/** The best at Alchemy first, each with a post. */
const characters = (posts: (AlchemyPost | null)[], isInLab: boolean) => ({
  CauldronJobs1: posts.map((post) => jobOf(post, 1)),
  Lab: [isInLab ? LAB_LINE : list(6)],
  ...Object.fromEntries(
    posts.flatMap((_, i) => [
      [`Lv0_${i}`, list(21, { 5: posts.length > 1 ? 100 - i : 0, 12: 40 })],
      [`AFKtarget_${i}`, "Laboratory"],
    ])
  ),
});

/** The four Boosts of each cauldron, then four places for each liquid: the
 *  third is its Cap, the fourth its Rate. */
const upgrades = (
  liquids: SimLiquidLevels[],
  cauldrons: SimCauldron[],
  what: "level" | "progress"
): unknown[] =>
  list(
    32,
    Object.fromEntries([
      ...cauldrons.flatMap(({ speed, luck, cost, extra }, i) =>
        [speed, luck, cost, extra].map((boost, j) => [4 * i + j, boost[what]])
      ),
      ...liquids.flatMap(({ cap, rate }, i) => [
        [18 + 4 * i, cap[what]],
        [19 + 4 * i, rate[what]],
      ]),
    ])
  );

export const alchemySave = ({
  levels,
  left = 0,
  boron = 5,
  particles = 1e9,
  liquids = [1e6, 1e6, 1e6, 1e6],
  tags = 0,
  tagsBought = 0,
  storage = {},
  posts = ["none"],
  sigils = [],
  isLabBonusOn = false,
  vials = {},
  fragments = 0,
  prismatic = [],
  liquidLevels = [],
  cauldrons = [],
  paid = [list(12) as number[], [], [0, 0], []],
  coins,
  clock,
  equinox,
  builtAt,
}: SavedAccount): RawJson =>
  ({
    lastUpdated: builtAt,
    companion: { l: [] },
    data: {
      CauldronInfo: [
        ...[0, 1, 2, 3].map((cauldron) =>
          list(
            35,
            Object.fromEntries(
              Object.entries(levels)
                .filter(([i]) => Math.floor(Number(i) / 35) === cauldron)
                .map(([i, level]) => [Number(i) % 35, level])
            )
          )
        ),
        list(90, vials),
        list(
          4,
          Object.assign(
            {},
            cauldrons.map(({ progress }) => progress)
          )
        ),
        liquids,
        list(4),
        [],
        list(4),
        list(18, { 10: tagsBought }),
      ],
      ChestOrder: Object.keys(storage),
      ChestQuantity: Object.values(storage),
      // Every stack is counted by the game already.
      GreenStacks: Object.keys(storage),
      CauldUpgLVs: upgrades(liquidLevels, cauldrons, "level"),
      CauldUpgXPs: upgrades(liquidLevels, cauldrons, "progress"),
      ...(equinox === undefined ? {} : { Dream: list(6, { 5: equinox }) }),
      CauldronP2W: JSON.stringify([
        ...paid,
        Array.from({ length: 24 }, (_, i) => [
          sigils[i]?.charge ?? 0,
          sigils[i]?.tier ?? 0,
        ]).flat(),
        [0, 0],
      ]),
      OptLacc: list(701, {
        62: tags,
        135: left ?? "n",
        383: fragments,
        384: prismatic
          .map((i) => `${"_abc"[Math.floor(i / 35)]}${i % 35},`)
          .join(""),
        453: 1,
      }),
      Atoms: list(15, { 4: boron ?? "n" }),
      Divinity: list(40, { 39: particles }),
      AchieveReg: JSON.stringify(list(400)),
      UpgVault: list(90),
      Rift: [0],
      Arcane: list(63),
      ArcadeUpg: JSON.stringify(list(80)),
      Sushi: JSON.stringify([[], [], [], [], [], list(60).fill(-1)]),
      Research: JSON.stringify(list(12).map(() => list(20))),
      Cards1: JSON.stringify(["Copper"]),
      Spelunk: JSON.stringify(
        list(53).map((_, i) => (i === 50 ? [] : list(50)))
      ),
      FarmUpg: list(100),
      PTimeAway_0: 100,
      ...(coins === undefined ? {} : { Money_0: coins }),
      ...(clock === undefined
        ? {}
        : {
            TimeAway: { GlobalTime: clock.time, ShopRestock: clock.toReset },
          }),
      CharacterClass_0: 1,
      ...characters(posts, isLabBonusOn),
    },
  }) as unknown as RawJson;
