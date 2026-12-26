// How a Cog hunt ended in words (#668), for the page and the Script's log.
import type { ConstructionHuntState } from "@/types/scripts";
import {
  HUNT_ROOM,
  HUNT_ROUNDS_WITHOUT_GAIN,
  HUNT_TIME_MS,
  type HuntReason,
} from "./hunt";

export const HUNT_REASONS: Record<HuntReason, string> = {
  noGain: `the new Cogs of ${HUNT_ROUNDS_WITHOUT_GAIN} rounds in a row made no better Cog board`,
  time: `it went on for ${HUNT_TIME_MS / 60_000} minutes`,
  littleRoom: `fewer than ${HUNT_ROOM} Spare places are free above those kept free`,
  nothingCollected: "the round before found no Cog to collect",
};

export const huntEndText = ({
  kind,
  why,
}: NonNullable<ConstructionHuntState["ended"]>): string => {
  switch (kind) {
    case "done":
      return `done for today: ${why}`;
    case "notCleaned":
      return `over, but the Spare places were not cleaned: ${why}`;
    case "doubt":
      return `ended by a doubt, and nothing more was trashed: ${why}`;
    case "notStarted":
      return `nothing was done: ${why}`;
  }
};
