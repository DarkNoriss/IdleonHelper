/** A Save with what the Particle upgrades are planned from, all of it made up
 *  and with no discount on any Bubble. */
import type { RawJson } from "../../../../../types/raw-json";

const list = (length: number, values: Record<number, unknown> = {}) =>
  Array.from({ length }, (_, i) => values[i] ?? 0);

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
  builtAt: number;
};

export const alchemySave = ({
  levels,
  left = 0,
  boron = 5,
  particles = 1e9,
  liquids = [1e6, 1e6, 1e6, 1e6],
  tags = 0,
  tagsBought = 0,
  storage = {},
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
        list(90),
        list(4),
        liquids,
        list(4),
        [],
        list(4),
        list(18, { 10: tagsBought }),
      ],
      ChestOrder: Object.keys(storage),
      ChestQuantity: Object.values(storage),
      CauldUpgLVs: list(32),
      CauldronP2W: JSON.stringify([[], [], [0, 0], [], list(48), [0, 0]]),
      OptLacc: list(701, { 62: tags, 135: left ?? "n", 384: "", 453: 1 }),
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
      Lv0_0: list(21),
      PTimeAway_0: 100,
      CharacterClass_0: 1,
    },
  }) as unknown as RawJson;
