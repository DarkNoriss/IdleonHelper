// What a place of the Cog board or a Side column holds and does, in words, and
// the places it boosts. Facts: docs/game-data/construction.md.
import { placeText } from "@/shared/construction/place-words";
import {
  BOARD_PLACES,
  boostedPlaces,
  EMPTY,
  EXCOGIA_BOOSTS,
  type RuleCog,
} from "@/shared/construction/rules";
import type { CogShape } from "@/types/construction-save";
import type { ConstructionGlance, LaidBoard, LockGlance } from "./glance";
import {
  amount,
  and,
  count,
  filledText,
  percent,
  RATE_NAMES,
  span,
} from "./words";

export const SHAPES: Record<CogShape, { sign: string; words: string }> = {
  row: { sign: "↔", words: "the rest of its row" },
  column: { sign: "↕", words: "the rest of its column" },
  up: { sign: "↑", words: "the 6 places above it" },
  down: { sign: "↓", words: "the 6 places below it" },
  left: { sign: "←", words: "the 6 places left of it" },
  right: { sign: "→", words: "the 6 places right of it" },
  corners: { sign: "⁘", words: "4 places, each 2 across and 2 up or down" },
  around: { sign: "◇", words: "the 12 places within 2 steps" },
  adjacent: { sign: "+", words: "the 4 places beside it" },
  diagonal: { sign: "×", words: "the 4 places at its corners" },
  everything: { sign: "▣", words: "the rest of the Cog board" },
};

const JEWELS = ["Topaz", "Ruby", "Amethyst", "Garnet", "Emerald", "Bluegem"];

const numberIn = (name: string): number => Number(/\d+$/.exec(name)?.[0]);

/** The tier the game shows on a Small cog. */
export const smallTier = ({ name }: RuleCog): number => numberIn(name) + 1;

export const characterName = ({ name }: RuleCog): string =>
  name.replace(/^Player_/, "");

export const cogName = (cog: RuleCog): string => {
  switch (cog.kind) {
    case "player":
      return `${characterName(cog)}, a character`;
    case "small":
      return `Small cog, tier ${smallTier(cog)}`;
    case "jewel": {
      const jewel = JEWELS[numberIn(cog.name)];
      return jewel === undefined ? "Jewel Cog" : `${jewel}, a Jewel Cog`;
    }
    case "unknown":
      return cog.name === ""
        ? "A Cog that cannot be read"
        : `${cog.name}, a kind of Cog the app does not know`;
    default:
      return `${cog.kind[0]!.toUpperCase()}${cog.kind.slice(1)} Cog`;
  }
};

const isBoosting = ({ boosts }: RuleCog): boolean =>
  Object.values(boosts).some((boost) => boost > 0);

export const squareOf = (
  { squares }: LaidBoard,
  place: number
): number[] | null => squares.find((square) => square.includes(place)) ?? null;

export const cogAt = (
  { cogs }: ConstructionGlance,
  { layout }: LaidBoard,
  place: number
): RuleCog | null => {
  const id = layout[place] ?? EMPTY;
  return id === EMPTY ? null : (cogs.cogs[id] ?? null);
};

/** The places of the Cog board that what lies on `place` boosts. */
export const litPlaces = (
  glance: ConstructionGlance,
  laid: LaidBoard,
  place: number
): number[] => {
  const square = squareOf(laid, place);
  if (square) {
    return Array.from({ length: BOARD_PLACES }, (_, p) => p).filter(
      (p) => !square.includes(p)
    );
  }
  const cog = cogAt(glance, laid, place);
  return cog && isBoosting(cog) ? [...boostedPlaces(cog.shape, place)] : [];
};

export type PlaceWords = {
  name: string;
  text: string;
  /** What the player may want to change; "" for nothing. */
  warning: string;
};

/** What the boosts of a place reach. */
const reachText = (
  glance: ConstructionGlance,
  laid: LaidBoard,
  lit: readonly number[],
  boosts: Pick<RuleCog["boosts"], "buildRate" | "flaggyRate" | "flags"> & {
    constructionExp: number;
  }
): Pick<PlaceWords, "text" | "warning"> => {
  const { buildRate, constructionExp, flaggyRate, flags } = boosts;
  if (flags > 0) {
    const standing = glance.locks.filter(
      ({ place, hasFlag }) => hasFlag && lit.includes(place)
    ).length;
    return standing > 0
      ? {
          text: `${count(standing, "Flag stands", "Flags stand")} there.`,
          warning: "",
        }
      : {
          text: "",
          warning: "No Flag stands there, so that boost does nothing here.",
        };
  }
  const reached = lit.flatMap((place) => cogAt(glance, laid, place) ?? []);
  const characters = reached.filter(({ kind }) => kind === "player").length;
  if (characters > 0) {
    return {
      text: `It reaches ${count(characters, "character")}.`,
      warning: "",
    };
  }
  // A Cog with a rate of its own is boosted too; it earns no EXP.
  const others = reached.filter(
    ({ own }) =>
      (buildRate > 0 && own.buildRate > 0) ||
      (flaggyRate > 0 && own.flaggyRate > 0)
  ).length;
  if (others === 0) {
    return {
      text: "",
      warning: "It reaches no character, so its boost does nothing here.",
    };
  }
  return {
    text: "",
    warning: `It reaches no character, only the rates of ${count(others, "other Cog")}${constructionExp > 0 ? ", and its EXP boost does nothing here" : ""}.`,
  };
};

const ownText = ({ own }: RuleCog): string => {
  const rates = (["buildRate", "flaggyRate"] as const)
    .filter((rate) => own[rate] > 0)
    .map((rate) => `${amount(own[rate])} ${RATE_NAMES[rate]}`);
  return [
    rates.length > 0 ? `Adds ${and(rates)} an hour before any boost.` : "",
    own.boardExp > 0
      ? `Adds ${percent(own.boardExp)} to the Construction EXP of every character.`
      : "",
  ]
    .filter((part) => part !== "")
    .join(" ");
};

/** What its boosts raise and where; "" for a Cog without one. */
const boostText = ({ boosts, shape }: RuleCog): string => {
  const raised = [
    ...(["buildRate", "constructionExp", "flaggyRate"] as const)
      .filter((rate) => boosts[rate] > 0)
      .map((rate) => `the ${RATE_NAMES[rate]} by ${percent(boosts[rate])}`),
    ...(boosts.flags > 0
      ? [`the fill of Flags by ${percent(boosts.flags)}`]
      : []),
  ];
  return shape === "none" || raised.length === 0
    ? ""
    : `Raises ${and(raised)} for ${SHAPES[shape].words}.`;
};

/** What a Cog gives wherever it lies. */
export const givesText = (cog: RuleCog): string =>
  cog.small
    ? `Raises the ${RATE_NAMES[cog.small.rate]} by ${percent(cog.small.percent)} in a Side column.`
    : [boostText(cog), ownText(cog)].filter((text) => text !== "").join(" ") ||
      "Gives nothing.";

const characterText = (cog: RuleCog, laid: LaidBoard, place: number) => {
  const { own } = cog;
  const boosts = laid.boosts[place];
  const boosted = boosts
    ? (["buildRate", "constructionExp", "flaggyRate"] as const)
        .filter((rate) => boosts[rate] > 0)
        .map((rate) => `${percent(boosts[rate])} ${RATE_NAMES[rate]}`)
    : [];
  return [
    `By itself it gives ${and([
      `${amount(own.buildRate)} build rate`,
      `${amount(own.flaggyRate)} Flaggy rate`,
      `${amount(own.constructionExp)} Construction EXP`,
    ])} an hour.`,
    boosted.length > 0
      ? `The Cogs around it add ${and(boosted)}.`
      : "No Cog boosts it here.",
  ].join(" ");
};

const lockWords = (
  glance: ConstructionGlance,
  lock: LockGlance
): Pick<PlaceWords, "text" | "warning"> => {
  const flag = lock.hasFlag ? "A Flag stands on it." : "No Flag stands on it.";
  return {
    text: [
      `Flags have to put in ${amount(lock.price)}; ${filledText(lock.filled, lock.price)} is there.`,
      flag,
      lock.full ? "" : `${timeSentence(glance, lock)}.`,
    ]
      .filter((part) => part !== "")
      .join(" "),
    warning: lock.full
      ? "It is full: it opens only while the Cog tab is open in the game."
      : "",
  };
};

/** The time until a Cog slot opens, for a list. */
export const timeToOpen = (
  { atLeast, sideColumnsOpen }: ConstructionGlance,
  { full, hasFlag, hours }: LockGlance
): string => {
  if (full) {
    return hasFlag ? "once the Cog tab is open" : "full, but no Flag on it";
  }
  if (hours === null) {
    return sideColumnsOpen === false ? "Side columns locked" : "unknown";
  }
  if (!Number.isFinite(hours)) {
    return atLeast.flaggyRate ? "unknown" : "never: the Flaggy rate is 0";
  }
  if (hours < 1 / 60) {
    return "under a minute";
  }
  return `${atLeast.flaggyRate ? "at most" : "about"} ${span(hours)}`;
};

const timeSentence = (glance: ConstructionGlance, lock: LockGlance): string =>
  lock.hours !== null && Number.isFinite(lock.hours)
    ? `Opens in ${timeToOpen(glance, lock)}`
    : `Time to open: ${timeToOpen(glance, lock)}`;

/** What lies on a place, by its index in `CogO`, and what it does. */
export const placeWords = (
  glance: ConstructionGlance,
  laid: LaidBoard,
  place: number
): PlaceWords => {
  const lock = glance.locks.find((one) => one.place === place);
  if (lock) {
    return { name: "Locked Cog slot", ...lockWords(glance, lock) };
  }
  const cog = cogAt(glance, laid, place);
  const unread = glance.unreadLocks.includes(place)
    ? "The Save does not say whether this Cog slot is open."
    : "";
  if (cog === null) {
    return { name: "No Cog", text: unread, warning: "" };
  }
  const { boosts, kind, known, shape, small } = cog;
  const done = (name: string, texts: string[], warning = ""): PlaceWords => ({
    name,
    text: [
      ...texts,
      known ? "" : "Some of its numbers cannot be read, so it may do more.",
      unread,
    ]
      .filter((text) => text !== "")
      .join(" "),
    warning,
  });
  if (small) {
    return done(cogName(cog), [
      `Raises the ${RATE_NAMES[small.rate]} of all characters by ${percent(small.percent)}, added up with the other Small cogs of its kind. Its place in the Side columns does not matter.`,
    ]);
  }
  if (kind === "player") {
    return done(cogName(cog), [characterText(cog, laid, place)]);
  }
  if (squareOf(laid, place)) {
    const reach = reachText(glance, laid, litPlaces(glance, laid, place), {
      ...EXCOGIA_BOOSTS,
      flaggyRate: 0,
      flags: 0,
    });
    return done(
      "Excogia, four Yin Cogs joined in a square",
      [
        `Together they raise the build rate of every other Cog by ${percent(EXCOGIA_BOOSTS.buildRate)} and the EXP of every character by ${percent(EXCOGIA_BOOSTS.constructionExp)}.`,
        reach.text,
        `This piece: ${ownText(cog)}`,
      ],
      reach.warning
    );
  }
  if (kind === "yin") {
    return done(cogName(cog), [
      "Boosts nothing: it does so only with the three other pieces in the right square of four.",
      ownText(cog),
    ]);
  }
  if (!isBoosting(cog) || shape === "none") {
    return done(cogName(cog), [
      known ? "Boosts no other Cog." : "",
      ownText(cog),
    ]);
  }
  const reach = reachText(glance, laid, litPlaces(glance, laid, place), boosts);
  return done(
    cogName(cog),
    [boostText(cog), reach.text, ownText(cog)],
    reach.warning
  );
};

/** One line for a screen reader. */
export const placeLabel = (words: PlaceWords, place: number): string =>
  `${words.name}, ${placeText(place)}`;
