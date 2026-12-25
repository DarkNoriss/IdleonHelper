// What the page leaves to the player, each line only when it applies.
import { itemName } from "@/shared/alchemy/item-names";
import type { AlchemyData } from "@/types/alchemy";
import type { DayGlance } from "./day-glance";
import { Heading } from "./parts";
import { sigilRows } from "./posts";
import type { DayState } from "./use-day";
import { count, materialText } from "./words";

/** How many of the closest Vials are named. */
const CLOSEST = 3;

const fromSave = (alchemy: AlchemyData) => {
  const { sigilSkips, boron, sigilsCharge } = alchemy;
  // One that is full has its charge already.
  const canCharge = sigilRows(alchemy).some(
    ({ hours }) => typeof hours === "number" && hours > 0
  );
  return [
    ...(sigilSkips !== null && sigilSkips > 0
      ? [
          `${count(sigilSkips, "Sigil skip")} held: each adds a day to all of Alchemy. Best used once the characters are where they should be and the liquids have room, as what is over a cap is lost`,
        ]
      : []),
    ...(boron !== null && boron < 1
      ? ["get the atom Boron: Particle upgrades come with it"]
      : []),
    ...(sigilsCharge === null && canCharge
      ? [
          "check that lab bonus 12, Sigils of Olden Alchemy, is on: no Sigil charges without it, and the Save does not show it",
        ]
      : []),
  ];
};

const fromPlan = ({ vials, uncounted }: DayGlance) => {
  const missing = vials.rows
    .filter(
      ({ stops, lacks }) => stops === "tooLittleMaterial" && (lacks ?? 0) > 0
    )
    .slice(0, CLOSEST)
    .map(
      ({ name, item, lacks }) =>
        `${materialText({ item, amount: lacks! })} for ${name}`
    );
  return [
    ...(missing.length > 0
      ? [`gather for the closest Vials: ${missing.join(", ")}`]
      : []),
    ...(uncounted.length > 0
      ? [
          `open the storage once, so that the game counts the stack of ${uncounted.map(itemName).join(", ")}. Nothing takes from it before`,
        ]
      : []),
  ];
};

export const LeftToYou = ({
  alchemy,
  state,
}: {
  alchemy: AlchemyData;
  state: DayState;
}) => {
  const lines = [
    ...fromSave(alchemy),
    ...(state.kind === "ready" ? fromPlan(state.day) : []),
  ];
  return (
    lines.length > 0 && (
      <section
        className="rounded-[5px] border border-border bg-panel p-3 font-mono"
        data-part="left-to-you"
      >
        <Heading>Left to you</Heading>
        <ul className="flex flex-col gap-0.5 text-[10.5px] leading-[1.5] text-text-dim">
          {lines.map((line) => (
            <li key={line}>· {line}</li>
          ))}
        </ul>
      </section>
    )
  );
};
