// Sigils and posts: each Sigil's charge, and where each character works.
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import { CAULDRON_NAMES } from "@/shared/alchemy/bubble-labels";
import type { PostsPlan } from "@/shared/alchemy/posts";
import { type AlchemySettings, isPerCauldron } from "@/shared/alchemy/settings";
import { HIGHEST_TIER, hoursToNextTier, SIGILS } from "@/shared/alchemy/sigils";
import {
  type AlchemyData,
  type AlchemyPost,
  CAULDRON_ORDER,
} from "@/types/alchemy";
import { Cell, Heading, NumberInput, Row, Table } from "./parts";
import type { DayState } from "./use-day";
import {
  count,
  idle,
  joined,
  liquidName,
  notPlanned,
  type RowText,
  UNKNOWN,
} from "./words";

const TIERS = ["Unlocked", "Boosted", "Jade", "Ethereal", "Eclectic"] as const;

const BECAUSE: Record<NonNullable<PostsPlan["because"]>, string> = {
  allPlaced: "every character already works where it would go",
  noLabBonus: "lab bonus 12 is off, and no Sigil charges without it",
  workersUnread: "the Save does not say where the characters work",
  labBonusUnread:
    "nobody has to move, as far as the Save says: it does not show whether lab bonus 12 is on, without which no Sigil charges",
};

export type SigilRow = {
  name: string;
  tier: number | null;
  charge: number | null;
  /** On it by the Save; null while it does not say of every character. */
  characters: number | null;
  /** At the most; "none" when it has no next tier for now. */
  hours: number | "none" | null;
};

/** Few enough steps for a render: 24 Sigils and the account's characters. */
export const sigilRows = ({
  sigils,
  sigilRate,
  workers,
}: AlchemyData): SigilRow[] => {
  const allRead =
    workers.length > 0 && workers.every(({ post }) => post !== null);
  return sigils.map((sigil, place) => {
    const characters = workers
      .filter(
        ({ post }) =>
          post !== null &&
          post !== "none" &&
          post.at === "sigil" &&
          post.sigil === place
      )
      .map(({ character }) => character);
    const hours = hoursToNextTier(place, sigil, {
      rate: sigilRate.atLeast,
      characters,
    });
    return {
      name: SIGILS[place]!.name,
      tier: sigil.tier,
      charge: sigil.charge,
      characters: allRead ? characters.length : null,
      // One who cannot be read may charge it.
      hours: hours === Number.POSITIVE_INFINITY && !allRead ? null : hours,
    };
  });
};

const within = (hours: number): string =>
  `within ${formatDurationHours(hours)}`;

/** The soonest next tier of all Sigils. */
export const nextTierText = (rows: readonly SigilRow[]): string => {
  const hours = rows.flatMap((row) =>
    typeof row.hours === "number" ? [row.hours] : []
  );
  const soonest = Math.min(...hours);
  if (soonest === 0) {
    return "waits now";
  }
  if (Number.isFinite(soonest)) {
    return within(soonest);
  }
  if (rows.some((row) => row.hours === null)) {
    return UNKNOWN;
  }
  return hours.length > 0 ? "nobody charges one" : "none left";
};

const postText = (post: AlchemyPost | null): string => {
  if (post === null) {
    return UNKNOWN;
  }
  if (post === "none") {
    return "nowhere";
  }
  switch (post.at) {
    case "cauldron":
      return `${CAULDRON_NAMES[CAULDRON_ORDER[post.cauldron]!]} cauldron`;
    case "liquid":
      return liquidName(post.liquid);
    case "sigil":
      return SIGILS[post.sigil]?.name ?? UNKNOWN;
    default:
      return post satisfies never;
  }
};

export const postsText = (alchemy: AlchemyData, state: DayState): RowText => {
  const full = sigilRows(alchemy).filter(({ hours }) => hours === 0).length;
  const raise =
    full === 0
      ? ""
      : `${count(full, "full Sigil")}, raised when the fourth tab opens`;
  if (state.kind !== "ready") {
    return full === 0
      ? idle(notPlanned(state))
      : { now: raise, more: notPlanned(state), isIdle: false };
  }
  const { moves, because } = state.day.posts;
  if (moves.length > 0) {
    return {
      now: joined([`${count(moves.length, "character")} would move`, raise]),
      more: "moving is free and loses nothing",
      isIdle: false,
    };
  }
  const why = because === null ? "" : BECAUSE[because];
  return full === 0 ? idle(why) : { now: raise, more: why, isIdle: false };
};

const tierText = (tier: number | null): string =>
  tier === null
    ? UNKNOWN
    : tier < 0
      ? "not found"
      : `${tier}, ${TIERS[tier] ?? UNKNOWN}`;

const hoursText = ({ hours, tier }: SigilRow): string => {
  if (hours === null) {
    return UNKNOWN;
  }
  if (hours === "none") {
    return tier === HIGHEST_TIER ? "at the highest" : "not opened yet";
  }
  if (hours === 0) {
    return "waits for the fourth tab";
  }
  return Number.isFinite(hours) ? within(hours) : "nobody charges it";
};

const chargeText = (place: number, { charge, tier }: SigilRow): string => {
  if (charge === null) {
    return UNKNOWN;
  }
  const next = tier === null ? undefined : SIGILS[place]!.charges[tier + 1];
  return next === undefined
    ? notateNumber(charge)
    : `${notateNumber(charge)} of ${notateNumber(next)}`;
};

export const PostsDetail = ({
  alchemy,
  settings: { perCauldron },
  onSettings,
  state,
}: {
  alchemy: AlchemyData;
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
  state: DayState;
}) => {
  const moves = state.kind === "ready" ? state.day.posts.moves : null;
  const wouldGo = (character: number, post: AlchemyPost | null): string => {
    if (state.kind !== "ready") {
      return notPlanned(state);
    }
    const move = moves?.find((one) => one.character === character);
    return move ? postText(move.to) : post === null ? UNKNOWN : "stays";
  };
  return (
    <div className="flex flex-col gap-3 text-[10.5px]">
      <div className="flex items-center gap-1.5" data-part="settings">
        <NumberInput
          isValid={isPerCauldron}
          label="characters for each cauldron"
          onChange={(next) => onSettings({ perCauldron: next })}
          value={perCauldron}
        />
        characters, 0 to 4, go to each cauldron that is not done
      </div>
      <section data-part="sigils">
        <Heading
          note={joined(
            [
              "The time is the longest it can take, by what the Save shows of the charging rate and who works there now.",
              alchemy.sigilsCharge === null
                ? "It counts only if lab bonus 12 is on, which the Save does not show."
                : "",
            ],
            " "
          )}
        >
          Sigils
        </Heading>
        <Table heads={["Sigil", "tier", "charge", "characters", "next tier"]}>
          {sigilRows(alchemy).map((row, place) => (
            <Row key={row.name}>
              <Cell>{row.name}</Cell>
              <Cell>{tierText(row.tier)}</Cell>
              <Cell>{chargeText(place, row)}</Cell>
              <Cell>{row.characters ?? UNKNOWN}</Cell>
              <Cell>{hoursText(row)}</Cell>
            </Row>
          ))}
        </Table>
      </section>
      <section data-part="characters">
        <Heading>Characters</Heading>
        {alchemy.workers.length === 0 ? (
          <div className="text-text-dim">the Save names no character</div>
        ) : (
          <Table
            heads={["character", "Alchemy level", "works at", "would go to"]}
          >
            {alchemy.workers.map(({ character, level, post }) => (
              <Row key={character}>
                <Cell>{character + 1}</Cell>
                <Cell>{level ?? UNKNOWN}</Cell>
                <Cell>{postText(post)}</Cell>
                <Cell>{wouldGo(character, post)}</Cell>
              </Row>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
};
