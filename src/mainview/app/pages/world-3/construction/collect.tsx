// What the collect row opens to: the new Cogs and the room for them.
import { makerName } from "@/shared/construction/place-words";
import type { ConstructionGlance } from "./glance";
import {
  freeText,
  jewelCogsText,
  keptFreeText,
  waitingText,
} from "./jobs-words";
import { atLeastText } from "./words";

export const CollectDetail = ({ glance }: { glance: ConstructionGlance }) => {
  const { sparePlacesUsable, waiting } = glance.jobs.collect;
  const lines: [name: string, text: string][] = [
    ...waiting.map((n, maker): [string, string] => [
      `${makerName(maker)} Cogs waiting`,
      waitingText(n),
    ]),
    ["Jewel Cogs left today", jewelCogsText(glance)],
    [
      "Spare places free",
      `${freeText(glance)}, of ${atLeastText(sparePlacesUsable)}`,
    ],
    ["Spare places to keep free", keptFreeText(glance)],
  ];
  return (
    <div className="flex flex-col gap-2 font-mono text-[11px] text-text-dim">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {lines.map(([name, text]) => (
          <div className="contents" key={name}>
            <dt>{name}</dt>
            <dd className="text-foreground">{text}</dd>
          </div>
        ))}
      </dl>
      <p>
        Jewel Cogs not taken are lost at the daily reset, and so is a Small cog
        that finds no free Spare place.
      </p>
    </div>
  );
};
