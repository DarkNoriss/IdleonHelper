// The Pay 2 Win tab as a Script sees it (#654, #698): what is picked in its
// four parts, the price of that, and which Sigil's panel is open. It is read
// from fixed pixels of a Frame (ADR 0064), and null is "cannot tell": nothing
// may be clicked on it.
//
// No Frame of #654 shows an upgrade picked, so everything about a picked one
// is "game code": its place, picture and font come from the game's own code
// and files, and nobody has seen it read in the game.

import {
  type ShownCoins,
  shownCoins,
} from "../../../../shared/alchemy/shown-coins";
import type { Game, Hsv, Point } from "../../../game/game";
import {
  type ButtonLook,
  buttonLook,
  by,
  isNear,
  isPanelGrey,
  readAt,
  TITLE_BAR,
} from "./alchemy-screen";
import { readDigitCells, readNumberAfter } from "./alchemy-text";
import {
  COINS,
  LIQUID_JARS,
  NO_LAB_BONUS,
  NOTHING_PICKED,
} from "./panel-marks";

type Eyes = Pick<Game, "readSlots" | "readText" | "readTexts">;

// ── What is picked ──────────────────────────────────────────────────────────

export const PARTS = {
  cauldron: {
    upgrades: ["speed", "newBubble", "boostReq"],
    buttons: { x: 99, step: 79, y: 136 },
    level: { x: 136, step: 79, y: 160 },
    price: { x: 27, y: 252, most: 5 },
    buy: { x: 248, y: 242 },
  },
  liquid: {
    upgrades: ["regen", "capacity"],
    buttons: { x: 432, step: 81, y: 136 },
    level: { x: 469, step: 81, y: 160 },
    price: { x: 374, y: 252, most: 5 },
    buy: { x: 516, y: 242 },
  },
  vials: {
    upgrades: ["attempts", "rng"],
    buttons: { x: 619, step: 76, y: 136 },
    level: { x: 656, step: 76, y: 160 },
    price: { x: 630, y: 252, most: 2 },
    buy: { x: 692, y: 242 },
  },
  player: {
    upgrades: ["speed", "exp"],
    buttons: { x: 609, step: 77, y: 333 },
    level: { x: 646, step: 77, y: 352 },
    price: { x: 557, y: 412, most: 4 },
    buy: { x: 685, y: 402 },
  },
} as const;

export type PayToWinPart = keyof typeof PARTS;
export type UpgradeOf<P extends PayToWinPart> =
  (typeof PARTS)[P]["upgrades"][number];

export type PayToWinPicks = {
  cauldron:
    | { cauldron: number; upgrade: UpgradeOf<"cauldron"> }
    | "none"
    | null;
  liquid: { liquid: number; upgrade: UpgradeOf<"liquid"> } | "none" | null;
  vials: UpgradeOf<"vials"> | "none" | null;
  player: UpgradeOf<"player"> | "none" | null;
};

/** By what a button of a part shows at its left edge: grey, or the colour of
 *  the picked one. That of a cauldron's says which cauldron it is. */
export const GREY = {
  cauldron: 87,
  liquid: 87,
  vials: 105,
  player: 75,
} as const;
export const HUES = {
  cauldron: [17, 72, 140, 27],
  liquid: [108],
  vials: [2],
  player: [102],
} as const satisfies Record<PayToWinPart, readonly number[]>;

type Pick_ = { index: number; hue: number };

/** Which button is picked, and the place of its colour. */
const pickedButton = (
  part: PayToWinPart,
  buttons: Hsv[]
): Pick_ | "none" | null => {
  const found: Pick_[] = [];
  for (const [index, { h, s, v }] of buttons.entries()) {
    if (s === 0 && isNear(v, GREY[part])) {
      continue;
    }
    const hue = HUES[part].findIndex((one) => isNear(h, one));
    if (hue === -1 || s < 140 || v < 170) {
      return null;
    }
    found.push({ index, hue });
  }
  return found.length > 1 ? null : (found[0] ?? "none");
};

export const buttonPoints = (part: PayToWinPart): Point[] => {
  const { upgrades, buttons } = PARTS[part];
  return upgrades.map((_, i) => ({
    x: buttons.x + buttons.step * i + 3,
    y: buttons.y + TITLE_BAR + 20,
  }));
};

/** On the first liquid cauldron, whose place the picked one takes. */
export const JAR: Point = { x: 397, y: 173 };
/** On the first of the two lines that show when nothing is picked. */
export const CAULDRON_WORDS = {
  point: { x: 174, y: 244 },
  piece: { width: 200, height: 14, brightV: 200 },
} as const;
export const LIQUID_WORDS = {
  point: { x: 478, y: 244 },
  piece: { width: 180, height: 14, brightV: 200 },
} as const;

/** What is picked in each part. */
export const readPayToWinPicks = async (
  game: Pick<Game, "readSlots">
): Promise<PayToWinPicks> => {
  const parts = Object.keys(PARTS) as PayToWinPart[];
  const [jar, ...buttons] = await readAt(game, [
    JAR,
    ...parts.flatMap(buttonPoints),
  ]);
  const pickIn = (part: PayToWinPart) => {
    const from = parts
      .slice(0, parts.indexOf(part))
      .reduce((sum, one) => sum + PARTS[one].upgrades.length, 0);
    return pickedButton(
      part,
      buttons
        .slice(from, from + PARTS[part].upgrades.length)
        .map(({ hsv }) => hsv)
    );
  };
  const saysNothing = async (
    { point, piece }: typeof CAULDRON_WORDS | typeof LIQUID_WORDS,
    mask: number
  ) => (await readAt(game, [point], piece))[0]!.mask === mask;

  const cauldron = pickIn("cauldron");
  const liquid = pickIn("liquid");
  const vials = pickIn("vials");
  const player = pickIn("player");
  const jarIndex = LIQUID_JARS.indexOf(jar!.mask ?? 0);
  return {
    // Their buttons are not there while nothing is picked.
    cauldron: (await saysNothing(CAULDRON_WORDS, NOTHING_PICKED.cauldron))
      ? "none"
      : cauldron && cauldron !== "none"
        ? {
            cauldron: cauldron.hue,
            upgrade: PARTS.cauldron.upgrades[cauldron.index]!,
          }
        : null,
    liquid: (await saysNothing(LIQUID_WORDS, NOTHING_PICKED.liquid))
      ? "none"
      : liquid && liquid !== "none" && jarIndex !== -1
        ? { liquid: jarIndex, upgrade: PARTS.liquid.upgrades[liquid.index]! }
        : null,
    vials:
      vials && vials !== "none" ? PARTS.vials.upgrades[vials.index]! : vials,
    player:
      player && player !== "none"
        ? PARTS.player.upgrades[player.index]!
        : player,
  };
};

/** A cauldron or a liquid of its part while nothing is picked there. With one
 *  picked that one stands in the first place, and a click there drops it. All
 *  the clicks of this tab are game code. */
export const stationPoint = (
  part: "cauldron" | "liquid",
  station: number
): Point => ({
  x: part === "cauldron" ? 59 + 79 * station : 397 + 54 * station,
  y: 157 + TITLE_BAR,
});

/** In the middle of an upgrade's button. For Vials and the player it is a
 *  switch. */
export const upgradeButton = <P extends PayToWinPart>(
  part: P,
  upgrade: UpgradeOf<P>
): Point => {
  const { upgrades, level } = PARTS[part];
  const index = (upgrades as readonly string[]).indexOf(upgrade);
  return {
    x: level.x + level.step * index,
    y: (part === "player" ? 350 : 157) + TITLE_BAR,
  };
};

/** In the middle of the button under what is picked. */
export const buyPoint = (part: PayToWinPart): Point => {
  const { x, y } = PARTS[part].buy;
  return { x: x + 35, y: y + 16 + TITLE_BAR };
};

/** A price as the part prints it: its highest coins only. */
export const shownPriceOf = (part: PayToWinPart, coins: number): ShownCoins => {
  const { highest, counts } = shownCoins(coins);
  return { highest, counts: counts.slice(0, PARTS[part].price.most) };
};

// ── The level and the price ─────────────────────────────────────────────────

/** Of "LV ". */
export const LEVEL_WORDS = 25;

/** The level of an upgrade, "LV 12". Those of a cauldron and of a liquid show
 *  only while it is picked. */
export const readPayToWinLevel = <P extends PayToWinPart>(
  game: Pick<Game, "readText">,
  part: P,
  upgrade: UpgradeOf<P>
): Promise<number | null> => {
  const { upgrades, level } = PARTS[part];
  const index = (upgrades as readonly string[]).indexOf(upgrade);
  return readNumberAfter(game, {
    centre: level.x + level.step * index,
    y: level.y + TITLE_BAR,
    words: LEVEL_WORDS,
    reach: 33,
  });
};

/** Under "COST:", whose feet stand on the coins, and above their digits. */
const COIN_PIECE = { width: 24, height: 12, brightV: 200 } as const;
const UNDER_PIECE = { width: 8, height: 12, brightV: 200 } as const;
/** From one coin to the next: closer together when all five show. */
const STEPS = { all: 26, few: 30 } as const;

const coinOf = ({ mask, hsv }: { mask?: number; hsv: Hsv }): number | null => {
  const coin = COINS.findIndex(
    ([top, , h, s, v]) =>
      top === mask &&
      (s < 10 || isNear(hsv.h, h)) &&
      isNear(hsv.s, s) &&
      isNear(hsv.v, v)
  );
  return coin === -1 ? null : coin;
};

const DIGIT = /^\d$/;

/** The coins that stand at one of the two distances, null when they are not
 *  all to be read. */
const readCoins = async (
  game: Eyes,
  start: Point,
  step: number,
  most: number
): Promise<ShownCoins | null> => {
  const places = Array.from({ length: most }, (_, i) => by(start, step * i, 0));
  const looks = await readAt(
    game,
    [...places, by(start, step * most, 0)].map((at) => by(at, 12, 6)),
    COIN_PIECE
  );
  const tiers = looks.slice(0, most).map(coinOf);
  const none = tiers.indexOf(null);
  const count = none === -1 ? most : none;
  const [highest] = tiers;
  const isInOrder = tiers
    .slice(0, count)
    .every((tier, i) => tier === highest! - i);
  // Fewer than there is room for: nothing at all may stand after the last one,
  // which must be the lowest coin there is.
  const isEnded =
    step === STEPS.all
      ? count === most
      : count === most ||
        (looks[count]!.bright === 0 &&
          isPanelGrey(looks[count]!.hsv) &&
          highest === count - 1);
  if (highest === null || highest === undefined || !isInOrder || !isEnded) {
    return null;
  }
  const shown = places.slice(0, count);
  const under = await readAt(
    game,
    shown.map((at) => by(at, 14, 18)),
    UNDER_PIECE
  );
  // The first digit, and the second one after a "1" and after any other.
  const cells = await readDigitCells(
    game,
    shown.flatMap((at) => [10, 18, 19].map((dx) => by(at, dx, 12)))
  );
  const counts = shown.map((_, i) => {
    const [first, afterOne, afterOther] = cells.slice(3 * i, 3 * i + 3);
    // One digit alone stands where one after a "1" would.
    const isAlone = under[i]!.mask === COINS[tiers[i]!]![1];
    const second = isAlone || first === "1" ? afterOne : afterOther;
    return !DIGIT.test(second!) || !(isAlone || DIGIT.test(first!))
      ? null
      : Number(isAlone ? second : `${first}${second}`);
  });
  return counts.includes(null) ? null : { highest, counts: counts as number[] };
};

/**
 * The price of what is picked in a part. Compare it with `shownCoins`: the
 * highest five coins of it show for a cauldron and a liquid, two for Vials and
 * four for the players.
 */
export const readPayToWinPrice = async (
  game: Eyes,
  part: PayToWinPart
): Promise<ShownCoins | null> => {
  const { x, y, most } = PARTS[part].price;
  const start = { x, y: y + TITLE_BAR };
  return (
    (await readCoins(game, start, STEPS.all, most)) ??
    (await readCoins(game, start, STEPS.few, Math.min(most, 4)))
  );
};

/** The button under what is picked. "short" also at the highest level. */
export const readPayToWinButton = async (
  game: Pick<Game, "readSlots">,
  part: PayToWinPart
): Promise<ButtonLook | null> => {
  const { x, y } = PARTS[part].buy;
  const [button] = await readAt(game, [{ x: x + 5, y: y + TITLE_BAR + 8 }]);
  return buttonLook(button!.hsv);
};

// ── Sigils ──────────────────────────────────────────────────────────────────

const SIGILS_IN_ROW = 12;

export const SIGIL_PANEL = { width: 255, height: 148 } as const;

/** On a Sigil in the list. */
export const sigilPoint = (sigil: number): Point => ({
  x: 39 + 42 * (sigil % SIGILS_IN_ROW),
  y: 355 + 42 * Math.floor(sigil / SIGILS_IN_ROW) + TITLE_BAR,
});

/** The top left corner of a Sigil's panel, 255 x 148. Of the right half of the
 *  list, columns 6 to 11, it is game code: no Frame shows one. */
export const sigilPanel = (sigil: number): Point => {
  const column = sigil % SIGILS_IN_ROW;
  return {
    x: 57 + 42 * column - (column < SIGILS_IN_ROW / 2 ? 0 : 296),
    y: 301 + 23 * Math.floor(sigil / SIGILS_IN_ROW) + TITLE_BAR,
  };
};

/** Points inside a panel, clear of its text and of the loot log, then points
 *  outside it. Both reach to its edges: the panel of a Sigil in the right half
 *  stands only two pixels beside that of one in the left half. */
const INSIDE = [
  { dx: 249, dy: 6 },
  { dx: 254, dy: 70 },
  { dx: 0, dy: 70 },
  { dx: 100, dy: 3 },
] as const;
const OUTSIDE = [
  { dx: -2, dy: 70 },
  { dx: 256, dy: 70 },
  { dx: 100, dy: -5 },
] as const;
/** The dark blue of the panel, through which a little of the ground shows. */
const isPanelBlue = ({ h, s, v }: Hsv): boolean =>
  isNear(h, 112) && s >= 195 && v >= 50 && v <= 85;

const NOTHING_PIECE = { width: 66, height: 14, brightV: 200 } as const;

/**
 * Whose panel is open, counted from 0 as in the Save. The panel shows 0.1 to
 * 1.1 s after the click, and "none" until then: a second click on the same
 * Sigil closes it again. "off" is none, where the game says that lab bonus 12
 * is off: no Sigil charges then (game code).
 */
export const readOpenSigil = async (
  game: Pick<Game, "readSlots">
): Promise<number | "none" | "off" | null> => {
  const points = [...INSIDE, ...OUTSIDE];
  const reads = await readAt(
    game,
    Array.from({ length: 2 * SIGILS_IN_ROW }, (_, sigil) =>
      points.map(({ dx, dy }) => by(sigilPanel(sigil), dx, dy))
    ).flat()
  );
  const open: number[] = [];
  for (let sigil = 0; sigil < 2 * SIGILS_IN_ROW; sigil++) {
    const looks = reads.slice(points.length * sigil);
    if (
      points.every((_, i) => isPanelBlue(looks[i]!.hsv) === i < INSIDE.length)
    ) {
      open.push(sigil);
    }
  }
  if (open.length > 0) {
    return open.length === 1 ? open[0]! : null;
  }
  const [words] = await readAt(game, [{ x: 267, y: 462 }], NOTHING_PIECE);
  const mask = words!.mask ?? 0;
  return mask === NOTHING_PICKED.sigil || mask === NOTHING_PICKED.firstSigil
    ? "none"
    : NO_LAB_BONUS.includes(mask)
      ? "off"
      : null;
};
