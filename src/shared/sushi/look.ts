/**
 * What the Sushi Station wants by a Save, for the Dashboard alerts (#822, ADR
 * 0120). Scoring the shop takes more than 50 ms on a rich account, so it
 * belongs in a worker (ADR 0014).
 */
import { parseSushiStation } from "@/parsers/sushi-station";
import { parseWhereabouts } from "@/parsers/whereabouts";
import { canGetToDesk } from "../research/trip";
import { type CycleHistory, saveBoard } from "./knowledge-rate";
import { stationModelFromSave } from "./optimizer";
import {
  isUse,
  SHAKER_KINDS,
  SHAKER_STAT,
  type ShakerKind,
  shakerFuelOf,
  shakerNow,
  shakersOwned,
} from "./shakers";
import { upgradeTerms } from "./upgrade-terms";
import { decideUpgrade, saffronBucks, shopFromSave } from "./upgrades";

export type SushiLookRequest = {
  readonly kind: "look";
  /** The Save's text: parsing it is work for the worker. */
  readonly text: string;
  readonly now: number;
  /** The player's reserve, which the Upgrade Script keeps too. */
  readonly reserveHours: number;
};

export type SushiLook = {
  /** The first purchase the Upgrade Script would make, in the words of its log;
   *  null when it would make none. */
  readonly upgrade: { readonly reason: string } | null;
  /** The Shakers one use of which gains something now. */
  readonly spices: readonly {
    readonly kind: ShakerKind;
    readonly reason: string;
    /** About what a Saffron pays; null for the others. */
    readonly bucks: number | null;
  }[];
};

const NOTHING: SushiLook = { upgrade: null, spices: [] };

export const sushiLook = ({
  text,
  now,
  reserveHours,
}: SushiLookRequest): SushiLook => {
  const save: unknown = JSON.parse(text);
  const station = parseSushiStation(save);
  const whereabouts = parseWhereabouts(save);
  if (
    station === null ||
    whereabouts === null ||
    // The station stands in the World 7 town, as the Research desk does.
    !canGetToDesk(whereabouts)
  ) {
    return NOTHING;
  }
  const cycles: CycleHistory = { now, summaries: [] };
  const shopping = decideUpgrade(shopFromSave(station), {
    reserveHours,
    extraTerms: upgradeTerms(station, cycles),
  });

  const levels = station.upgradeLevels;
  const sushi = station.rawSushiData as readonly (
    | readonly unknown[]
    | undefined
  )[];
  const numberAt = (list: number, at: number): number =>
    Number(sushi[list]?.[at] ?? 0) || 0;
  const board = saveBoard(station);
  const inputs = {
    board,
    uses: {
      salt: numberAt(4, SHAKER_STAT.salt),
      pepper: numberAt(4, SHAKER_STAT.pepper),
      saffron: numberAt(4, SHAKER_STAT.saffron),
    },
    owned: shakersOwned(levels),
    discovery: (sushi[5] ?? []).map(Number),
    fuel: shakerFuelOf(
      levels,
      station.doubledUpgrades,
      stationModelFromSave(station),
      board,
      station.fuelCurrent
    ),
  };
  return {
    upgrade: shopping.kind === "buy" ? { reason: shopping.reason } : null,
    spices: SHAKER_KINDS.flatMap((kind) => {
      const choice = shakerNow(kind, inputs);
      return isUse(choice)
        ? [
            {
              kind,
              reason: choice.reason,
              bucks: kind === "saffron" ? saffronBucks(station, levels) : null,
            },
          ]
        : [];
    }),
  };
};
