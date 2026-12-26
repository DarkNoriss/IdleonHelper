/** What Alchemy Auto plays and why it comes, as the player reads it on the page
 *  and in the log. */
import type {
  AlchemyJob,
  AlchemyPart,
  CycleCause,
  Look,
  NextRun,
} from "./due";

export const JOB_NAMES: Record<AlchemyJob, string> = {
  posts: "Sigils and posts",
  coins: "Pay 2 Win",
  prisma: "Prisma bubbles",
  particles: "Particle upgrades",
  cauldrons: "Cauldrons",
  liquids: "Liquids",
  vials: "Vial levels",
  bubbles: "Normal upgrades",
};

export const PART_NAMES: Record<AlchemyPart, string> = {
  sigils: "Sigils",
  coins: "Pay 2 Win",
  characters: "Posts",
  prisma: "Prisma bubbles",
  particles: "Particle upgrades",
  cauldrons: "Cauldrons",
  stored: "Stored progress",
  vials: "Vial levels",
  bubbles: "Normal upgrades",
  overflow: "Liquid that would run over",
};

/** "it came because …". */
export const CAUSE: Record<CycleCause, string> = {
  newDay: "a new Game day has begun",
  regular: "4 hours went by since it last did everything",
  particles: "Particle upgrades are left that can be paid",
  beforeReset: "the Particle upgrades left are lost at the daily reset",
  sigil: "a Sigil has the charge for its next tier",
  failed: "it tries again what went wrong",
  asked: "it was asked for",
};

/** "it comes back at … because …". */
export const COMES_BACK: Record<NextRun["why"], string> = {
  newDay: "the new Game day can begin by then",
  regular: "4 hours went by then since it last did everything",
  particles: "Particle upgrades are left that can be paid",
  beforeReset: "the Particle upgrades left are lost at the daily reset",
  sigil: "a Sigil has the charge for its next tier by then",
  failed: "it tries again what went wrong",
  look: "it looks at the Save again",
  noSave: "there is no Save to go by yet",
  newerSave: "it waits for a Save from after the last start of the app or game",
  frozen: "the picture of the game did not change",
};

/** What there is to say of these parts when none is played. */
export const nothingDueText = (
  { parts }: Look,
  of: readonly AlchemyPart[]
): string =>
  of
    .map((part) => {
      const { state, why } = parts[part];
      return `${PART_NAMES[part]}: ${
        state === "todo" ? "there is something to do, later" : why
      }`;
    })
    .join("; ");
