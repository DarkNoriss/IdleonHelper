// The Pay 2 Win part of the fake Game: what the clicks there do by the game's
// code, and what the tab shows (#706). Its Sigils are in `alchemy-sim.ts`.

import {
  type PayToWinUpgrade,
  payToWinPrice,
} from "../../../../../shared/alchemy/pay-to-win";
import { shownCoins } from "../../../../../shared/alchemy/shown-coins";
import type {
  Hsv,
  Point,
  SlotRead,
  TextPlace,
} from "../../../../game/game";
import { TITLE_BAR } from "../alchemy-screen";
import { COINS, LIQUID_JARS, NOTHING_PICKED } from "../panel-marks";
import {
  buttonPoints,
  buyPoint,
  CAULDRON_WORDS,
  GREY,
  HUES,
  JAR,
  LEVEL_WORDS,
  LIQUID_WORDS,
  PARTS,
  type PayToWinPart,
  stationPoint,
  upgradeButton,
} from "../pay-to-win-screen";
import { line, priceWidth, same, widthOf } from "./sim-text";

/** The place of the cauldron or the liquid, 0 for the others, and of the
 *  upgrade. */
type Pick_ = { station: number; upgrade: number };

export type PayToWinState = {
  /** As the Save has them, one row a part. */
  levels: Record<PayToWinPart, number[]>;
  coins: number;
  picks: Record<PayToWinPart, Pick_ | null>;
};

const NAMES = Object.keys(PARTS) as PayToWinPart[];
const PAYABLE: Hsv = { h: 58, s: 150, v: 250 };
const SHORT: Hsv = { h: 0, s: 0, v: 217 };
const PANEL: Hsv = { h: 0, s: 0, v: 93 };
const UNKNOWN: Hsv = { h: 138, s: 97, v: 58 };
/** Four of each. */
const STATIONS = 4;
const isStation = (part: PayToWinPart): part is "cauldron" | "liquid" =>
  part === "cauldron" || part === "liquid";

const upgradeOf = (
  part: PayToWinPart,
  { station, upgrade }: Pick_
): PayToWinUpgrade => {
  const kind = PARTS[part].upgrades[upgrade]!;
  return {
    group: part,
    kind,
    ...(part === "cauldron" ? { cauldron: station } : {}),
    ...(part === "liquid" ? { liquid: station } : {}),
  } as PayToWinUpgrade;
};

export const createPayToWinSim = (
  state: PayToWinState,
  isCovered: (read: string) => boolean,
  asksCoins: (coins: number) => number = (coins) => coins
) => {
  const placeOf = (part: PayToWinPart, { station, upgrade }: Pick_): number =>
    PARTS[part].upgrades.length * station + upgrade;
  const priceOf = (part: PayToWinPart, pick: Pick_): number =>
    asksCoins(
      payToWinPrice(
        upgradeOf(part, pick),
        state.levels[part][placeOf(part, pick)]!
      )
    );

  const nameOf = (point: Point): string => {
    for (const part of NAMES) {
      if (same(point, buyPoint(part))) {
        return `pay buy ${part}`;
      }
      const pick = state.picks[part];
      if (isStation(part)) {
        const station = Array.from({ length: STATIONS }).findIndex((_, i) =>
          same(point, stationPoint(part, i))
        );
        if (station === 0 && pick !== null) {
          return `pay drop ${part}`;
        }
        if (station !== -1 && pick === null) {
          return `pay ${part} ${station}`;
        }
      }
      const upgrade = PARTS[part].upgrades.findIndex((one) =>
        same(point, upgradeButton(part, one as never))
      );
      if (upgrade !== -1 && (pick !== null || !isStation(part))) {
        return `pay up ${part} ${upgrade}`;
      }
    }
    return "other";
  };

  const act = (click: string): void => {
    const [, what, of, index] = click.split(" ");
    if (what === "buy") {
      const part = of as PayToWinPart;
      const pick = state.picks[part];
      if (pick !== null && state.coins >= priceOf(part, pick)) {
        state.coins -= priceOf(part, pick);
        state.levels[part][placeOf(part, pick)]!++;
      }
    } else if (what === "drop") {
      state.picks[of as PayToWinPart] = null;
    } else if (what === "up") {
      const part = of as PayToWinPart;
      const pick = state.picks[part];
      const upgrade = Number(index);
      state.picks[part] =
        !isStation(part) && pick?.upgrade === upgrade
          ? null
          : { station: pick?.station ?? 0, upgrade };
    } else {
      state.picks[what as PayToWinPart] = { station: Number(of), upgrade: 0 };
    }
  };

  /** Each coin of a price: where it stands, which it is and how many. */
  const coinsOf = (part: PayToWinPart) => {
    const pick = state.picks[part];
    if (pick === null || isCovered("coins")) {
      return [];
    }
    const { x, y, most } = PARTS[part].price;
    const { highest, counts } = shownCoins(priceOf(part, pick));
    const step = counts.length === 5 ? 26 : 30;
    return counts.slice(0, most).map((count, i) => ({
      x: x + step * i,
      y: y + TITLE_BAR,
      tier: highest - i,
      count,
    }));
  };

  const readPoint = (point: Point): Partial<SlotRead> => {
    const { cauldron, liquid } = state.picks;
    if (same(point, CAULDRON_WORDS.point)) {
      return cauldron ? {} : { mask: NOTHING_PICKED.cauldron };
    }
    if (same(point, LIQUID_WORDS.point)) {
      return liquid ? {} : { mask: NOTHING_PICKED.liquid };
    }
    if (same(point, JAR)) {
      return { mask: LIQUID_JARS[liquid?.station ?? 0]! };
    }
    for (const part of NAMES) {
      const pick = state.picks[part];
      const button = buttonPoints(part).findIndex((one) => same(one, point));
      if (button !== -1) {
        const hues: readonly number[] = HUES[part];
        return {
          hsv: isCovered("pick")
            ? UNKNOWN
            : pick?.upgrade === button
              ? { h: hues[pick.station % hues.length]!, s: 200, v: 220 }
              : { h: 0, s: 0, v: GREY[part] },
        };
      }
      const { buy } = PARTS[part];
      if (same(point, { x: buy.x + 5, y: buy.y + TITLE_BAR + 8 })) {
        const isPayable = pick !== null && state.coins >= priceOf(part, pick);
        return {
          hsv: isCovered("buy") ? UNKNOWN : isPayable ? PAYABLE : SHORT,
        };
      }
      for (const { x, y, tier, count } of coinsOf(part)) {
        const [top, under, h, s, v] = COINS[tier]!;
        if (same(point, { x: x + 12, y: y + 6 })) {
          return { mask: top, hsv: { h, s, v }, bright: 40 };
        }
        if (same(point, { x: x + 14, y: y + 18 })) {
          return count < 10 ? { mask: under } : { mask: 5 };
        }
      }
    }
    return { hsv: PANEL };
  };

  const readLine = (y: number): TextPlace[] =>
    NAMES.flatMap((part) => {
      const pick = state.picks[part];
      const { level, upgrades } = PARTS[part];
      const levels =
        y !== level.y + TITLE_BAR ||
        isCovered("paid level") ||
        (pick === null && isStation(part))
          ? []
          : upgrades.flatMap((_, upgrade) => {
              const place = placeOf(part, {
                station: pick?.station ?? 0,
                upgrade,
              });
              const text = String(state.levels[part][place]);
              const wide = LEVEL_WORDS + widthOf(text, priceWidth);
              const start = Math.round(
                level.x + level.step * upgrade - wide / 2
              );
              return line(text, start + LEVEL_WORDS, priceWidth);
            });
      const digits = coinsOf(part).flatMap((coin) => {
        if (y !== coin.y + 12) {
          return [];
        }
        const text = String(coin.count);
        return line(text, coin.x + (text.length === 1 ? 18 : 10), priceWidth);
      });
      return [...levels, ...digits];
    });

  return { nameOf, act, readPoint, readLine };
};
