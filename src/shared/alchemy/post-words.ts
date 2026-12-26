/** Where a character works, and why nobody moves, as the player reads it on the
 *  page and in the log. */
import { type AlchemyPost, CAULDRON_ORDER } from "@/types/alchemy";
import { CAULDRON_NAMES } from "./bubble-labels";
import type { PostsPlan } from "./posts";
import { SIGILS } from "./sigils";

export const POSTS_BECAUSE: Record<
  NonNullable<PostsPlan["because"]>,
  string
> = {
  allPlaced: "every character already works where it would go",
  noLabBonus: "lab bonus 12 is off, and no Sigil charges without it",
  workersUnread: "the Save does not say where the characters work",
  labBonusUnread:
    "nobody has to move, as far as the Save says: it does not show whether lab bonus 12 is on, without which no Sigil charges",
};

export const postName = (post: AlchemyPost): string => {
  if (post === "none") {
    return "nowhere";
  }
  switch (post.at) {
    case "cauldron":
      return `${CAULDRON_NAMES[CAULDRON_ORDER[post.cauldron]!]} cauldron`;
    case "liquid":
      return `liquid ${post.liquid + 1}`;
    case "sigil":
      return SIGILS[post.sigil]?.name ?? `Sigil ${post.sigil + 1}`;
    default:
      return post satisfies never;
  }
};
