// The Cog hunt on the page in words (#668).
import { huntEndText } from "@/shared/construction/hunt-words";
import { isJewelCogsOnly } from "@/shared/construction/settings";
import type { ConstructionHuntState } from "@/types/scripts";
import { whenText } from "../../world-7/research/auto-words";
import type { HuntView } from "./auto-view";
import { count } from "./words";

const DOES: Record<NonNullable<ConstructionHuntState["running"]>, string> = {
  look: "looks for a newer Save and plans",
  trash: "trashes Surplus Cogs",
  board: "lays the Cog board",
  collect: "collects Cogs",
};

const progress = ({
  closing,
  rounds,
  startedAt,
  withoutGain,
}: ConstructionHuntState): string =>
  [
    `${count(rounds, "round")} played, ${withoutGain} in a row without gain`,
    startedAt === null ? "" : `began ${whenText(startedAt)}`,
    closing === null
      ? ""
      : "it collects no more and only cleans the Spare places",
  ]
    .filter((part) => part !== "")
    .join(" · ");

/** What it does now, or how the last one ended. */
export const huntText = ({ isOn, state }: HuntView): string => {
  if (!isOn) {
    return state?.ended == null
      ? "not running. Started, it collects Ulti Cogs in rounds for about an hour to find better ones, and trashes hundreds of Surplus Cogs for good as it goes. At the end it leaves the Spare places free"
      : `the last one ${whenText(state.ended.at)}: ${huntEndText(state.ended)}. ${progress(state)}`;
  }
  if (state === null) {
    return "on: waits for its turn in the Queue";
  }
  const now =
    state.running !== null
      ? `now it ${DOES[state.running]}`
      : state.nextAt === null
        ? "waits for its turn in the Queue"
        : `looks for a newer Save ${whenText(state.nextAt)}`;
  return `on: ${now}. ${progress(state)}`;
};

export const huntSwitchText = (isSwitchedOn: boolean): string => {
  if (isJewelCogsOnly({ hunt: isSwitchedOn })) {
    return "it may play by itself: Construction Auto collects Jewel Cogs only, so that the Spare places stay free";
  }
  const start = isSwitchedOn
    ? "it may play by itself, though so far only the button starts it"
    : "it plays only when you start it";
  return `${start}: while no hunt is on, Construction Auto fills the free Spare places with Ulti Cogs`;
};
