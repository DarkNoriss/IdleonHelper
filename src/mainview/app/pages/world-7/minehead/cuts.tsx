import { cn } from "@/lib/utils";
import { CUT_NAMES } from "@/shared/minehead/plan-input";
import type { DepthChargeCuts } from "@/types/minehead";
import type { MineheadGlance } from "./glance";
import type { Chances, Part } from "./plan-keeper";
import { chanceText, partText } from "./plan-words";
import { UNKNOWN } from "./words";

/** The most that Legend talent 40 takes away, at level 5. */
const LEGEND_MOST = 3;

const TONES = {
  have: "text-success",
  "in part": "text-amber",
  missing: "text-warn",
  [UNKNOWN]: "text-text-muted",
} as const;

type Cut = {
  key: keyof DepthChargeCuts;
  has: keyof typeof TONES;
  name: string;
  more: string;
};

const owned = (has: boolean | null): Cut["has"] => {
  if (has === null) {
    return UNKNOWN;
  }
  return has ? "have" : "missing";
};

const legendTalent = ({ cuts, legendCut }: MineheadGlance): Cut => {
  const cut = {
    key: "legendTalent40",
    name: CUT_NAMES.legendTalent40,
  } as const;
  if (legendCut === null || legendCut === 0) {
    return {
      ...cut,
      has: legendCut === null ? UNKNOWN : "missing",
      more: "its first level takes one away, 5 levels take three",
    };
  }
  const takes = `level ${cuts.legendTalent40} takes ${legendCut} away`;
  return legendCut < LEGEND_MOST
    ? { ...cut, has: "in part", more: `${takes}, level 5 takes three` }
    : { ...cut, has: "have", more: takes };
};

const cutsOf = (glance: MineheadGlance): Cut[] => {
  const { superBit66, cloud41, emporium45 } = glance.cuts;
  const more = "takes one away";
  return [
    {
      key: "superBit66",
      has: owned(superBit66),
      name: CUT_NAMES.superBit66,
      more,
    },
    { key: "cloud41", has: owned(cloud41), name: CUT_NAMES.cloud41, more },
    {
      key: "emporium45",
      has: owned(emporium45),
      name: CUT_NAMES.emporium45,
      more,
    },
    legendTalent(glance),
  ];
};

/** What one more cut would do for the chance to win. */
const oneFewerText = (chance: Part<Chances>): string => {
  if (chance.kind !== "ready") {
    return `What one Depth Charge fewer would do for the chance to win: ${partText(chance.kind)}.`;
  }
  const { after, oneFewer } = chance.answer;
  return oneFewer === null
    ? "The next Opponent has one Depth Charge only, so no cut would help against it."
    : `One Depth Charge fewer would take a game from ${chanceText(after.chance)} to ${chanceText(oneFewer.chance)}, with the list to buy bought (modelled).`;
};

/** What outside Minehead takes Depth Charges away: the player's to get. */
export const Cuts = ({
  glance,
  chance,
}: {
  glance: MineheadGlance;
  chance: Part<Chances>;
}) => {
  const cuts = cutsOf(glance);
  const isAnyLeft = cuts.some(({ has }) => has !== "have");
  return (
    <details
      className="rounded-[5px] border border-border bg-panel font-mono"
      open
    >
      <summary className="cursor-pointer px-3 py-2.5 text-[12px] text-foreground">
        Left to you: fewer Depth Charges
      </summary>
      <div className="px-4 pb-3 text-[11px] leading-[1.6] text-text-dim">
        <p>
          Four things outside Minehead take Depth Charges away from every Turn,
          against each Opponent. One always stays.
        </p>
        <ul>
          {cuts.map(({ key, has, name, more }) => (
            <li data-cut={key} key={key}>
              <span className={cn("inline-block w-[60px]", TONES[has])}>
                {has}
              </span>{" "}
              <span className="text-foreground">{name}</span>: {more}
            </li>
          ))}
        </ul>
        {isAnyLeft && <p data-one-fewer>{oneFewerText(chance)}</p>}
        {cuts.some(({ has }) => has === UNKNOWN) && (
          <p className="text-text-muted">
            The Save does not tell those that are unknown, so the number of
            Depth Charges is unknown too.
          </p>
        )}
      </div>
    </details>
  );
};
