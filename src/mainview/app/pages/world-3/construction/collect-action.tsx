import type { ReactNode } from "react";
import { ActionLine } from "./action-line";
import type { ConstructionGlance } from "./glance";
import { count } from "./words";

export const COLLECT_LABEL = "collect new Cogs";

/** What the `collect` mode does, as far as the Save shows it. */
const pressText = ({ jobs }: ConstructionGlance): string => {
  const { freeSparePlaces, jewelCogsLeft, keptFree } = jobs.collect;
  if (keptFree === null) {
    return "Does nothing: the Save does not say how many Small cogs come a day, so not how many Spare places to keep free";
  }
  const room = freeSparePlaces.atLeast - keptFree;
  if (room <= 0) {
    return `No room by the Save: ${count(freeSparePlaces.atLeast, "Spare place")} free, and ${keptFree} stay free`;
  }
  return [
    `Fills up to ${count(room, "Spare place")} and leaves ${keptFree} free`,
    jewelCogsLeft === 0
      ? "Takes Cogs from the best maker down"
      : "Takes the day's Jewel Cogs first, then others from the best maker down",
    "A collected Cog cannot be put back. It works from any map",
  ].join(". ");
};

export const CollectAction = ({
  glance,
  button,
}: {
  glance: ConstructionGlance;
  button: ReactNode;
}) => (
  <ActionLine button={button} job="collect">
    {pressText(glance)}
  </ActionLine>
);
