import type { ReactNode } from "react";
import { FLAGS } from "@/shared/construction/cog-slots";
import { placeText } from "@/shared/construction/place-words";
import { ActionLine } from "./action-line";
import { nothingToFill } from "./flags-words";
import type { ConstructionGlance, LockGlance } from "./glance";

export const FLAGS_LABEL = "open full Flags and place all 4";

const places = (locks: readonly LockGlance[]): string =>
  locks.map(({ place }) => placeText(place)).join("; ");

/** What the `flags` mode does, as far as the Save shows it. */
const pressText = (glance: ConstructionGlance): string => {
  const nothing = nothingToFill(glance);
  if (nothing !== null) {
    return `Nothing to do: ${nothing}`;
  }
  const opens = glance.locks.filter(({ full, hasFlag }) => full && hasFlag);
  const locked = glance.locks.filter(
    (lock) => lock.takesFlag && !opens.includes(lock)
  );
  const planned = locked.slice(0, FLAGS);
  const to = planned.filter(({ hasFlag }) => !hasFlag);
  const from = locked.slice(FLAGS).filter(({ hasFlag }) => hasFlag);
  return [
    opens.length > 0 &&
      `Opens the Cog tab, on which the game opens ${places(opens)}`,
    from.length > 0 &&
      `Takes a Flag off ${places(from)}. What it has filled stays`,
    to.length > 0
      ? `Places a Flag on ${places(to)}`
      : "Moves no Flag: by the Save each stands on one of the cheapest Cog slots",
    "Costs nothing. It works from any map",
  ]
    .filter((part) => part !== false)
    .join(". ");
};

export const FlagsAction = ({
  glance,
  button,
}: {
  glance: ConstructionGlance;
  button: ReactNode;
}) => (
  <ActionLine button={button} job="flags">
    {pressText(glance)}
  </ActionLine>
);
