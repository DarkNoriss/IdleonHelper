// The Alchemy page (#648): its head, and one row per job in the order Alchemy
// Auto plays them. It paints from the Save at once, and the day's plan joins it
// from a worker. Only a button starts a Script: Alchemy Auto's, or a row's own.
import { type ReactNode, useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { SmBtn } from "@/components/terminal/sm-btn";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { bubbleLabel } from "@/shared/alchemy/bubble-labels";
import { flatLevels } from "@/shared/alchemy/bubble-order";
import { bubbleAt } from "@/shared/alchemy/bubbles";
import type { AlchemyJob } from "@/shared/alchemy/due";
import { HIGHEST_VIAL } from "@/shared/alchemy/formulas";
import type { AlchemySettings } from "@/shared/alchemy/settings";
import type { AlchemyData } from "@/types/alchemy";
import type { AlchemyPriceOff } from "@/types/scripts";
import { AttemptsDetail, attemptsText } from "./attempts";
import { AutoPanel, PastCycles, RowSwitch } from "./auto-panel";
import { type AutoView, NO_AUTO } from "./auto-view";
import { CauldronsDetail, cauldronsText } from "./cauldrons";
import { CoinsDetail, coinsText } from "./coins";
import { shareOfHighest } from "./day-glance";
import { LeftToYou } from "./left-to-you";
import { LiquidsDetail, liquidsRowText } from "./liquids";
import { NormalDetail, normalText } from "./normal";
import { ParticlesDetail, particlesText } from "./particles";
import { nextTierText, PostsDetail, postsText, sigilRows } from "./posts";
import { PrismaDetail, prismaText } from "./prisma";
import { type DayState, useDay } from "./use-day";
import { VialsDetail, vialsText } from "./vials";
import { PLANNING, type RowText, UNKNOWN } from "./words";

export type RowKey =
  | "posts"
  | "coins"
  | "prisma"
  | "particles"
  | "cauldrons"
  | "liquids"
  | "vials"
  | "normal"
  | "attempts";

/** The job a row stands for. The attempts have none before #707. */
const jobOf = (row: RowKey): AlchemyJob | null =>
  row === "attempts" ? null : row === "normal" ? "bubbles" : row;

type ViewProps = {
  alchemy: AlchemyData;
  settings: AlchemySettings;
  onSettings: (patch: Partial<AlchemySettings>) => void;
  state: DayState;
};

/** In the order Alchemy Auto plays them. */
const ROWS: readonly {
  key: RowKey;
  title: string;
  text: (props: ViewProps) => RowText;
  detail: (props: ViewProps) => ReactNode;
}[] = [
  {
    key: "posts",
    title: "Sigils and posts",
    text: ({ alchemy, state }) => postsText(alchemy, state),
    detail: (props) => <PostsDetail {...props} />,
  },
  {
    key: "coins",
    title: "Pay 2 Win",
    text: ({ alchemy, settings, state }) =>
      coinsText(alchemy, settings.coinShare, state),
    detail: (props) => <CoinsDetail {...props} />,
  },
  {
    key: "prisma",
    title: "Prisma bubbles",
    text: ({ alchemy, settings }) => prismaText(alchemy, settings.prismaOrder),
    detail: ({ alchemy, settings, onSettings }) => (
      <PrismaDetail
        alchemy={alchemy}
        onChange={(prismaOrder) => onSettings({ prismaOrder })}
        order={settings.prismaOrder}
      />
    ),
  },
  {
    key: "particles",
    title: "Particle upgrades",
    text: ({ alchemy, state }) => particlesText(alchemy, state),
    detail: (props) => <ParticlesDetail {...props} />,
  },
  {
    key: "cauldrons",
    title: "Cauldrons",
    text: ({ state }) => cauldronsText(state),
    detail: (props) => <CauldronsDetail {...props} />,
  },
  {
    key: "liquids",
    title: "Liquids",
    text: ({ state }) => liquidsRowText(state),
    detail: (props) => <LiquidsDetail {...props} />,
  },
  {
    key: "vials",
    title: "Vial levels",
    text: ({ state }) => vialsText(state),
    detail: (props) => <VialsDetail {...props} />,
  },
  {
    key: "normal",
    title: "Normal upgrades",
    text: ({ state }) => normalText(state),
    detail: (props) => <NormalDetail {...props} />,
  },
  {
    key: "attempts",
    title: "Vial attempts",
    text: ({ alchemy, state }) => attemptsText(alchemy, state),
    detail: (props) => <AttemptsDetail {...props} />,
  },
];

/** What counts as near the highest value in the head, whatever the setting. */
const HIGH = 0.9;

/** "3 of 40 found": Bubbles near their highest value, of those that have one. */
const highText = (levels: readonly (number | null)[]): string => {
  if (levels.every((level) => level === null)) {
    return UNKNOWN;
  }
  const shares = levels.flatMap((level, flatIndex) => {
    const bubble = bubbleAt(flatIndex);
    const share = bubble && level ? shareOfHighest(bubble, level) : null;
    return share === null ? [] : [share];
  });
  return `${shares.filter((share) => share >= HIGH).length} of ${shares.length} found`;
};

const highestVials = (levels: readonly (number | null)[]): string =>
  levels.every((level) => level === null)
    ? UNKNOWN
    : `${levels.filter((level) => level === HIGHEST_VIAL).length} of ${levels.length}`;

const Tile = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-[4px] border border-border-soft bg-panel-2 px-2.5 py-1.5">
    <div className="text-[10px] text-text-dim">{label}</div>
    <div className="text-[15px] font-medium text-foreground">{value}</div>
  </div>
);

const Head = ({
  alchemy,
  savedAt,
  older,
}: {
  alchemy: AlchemyData;
  savedAt: number | null;
  older: boolean;
}) => {
  const { bubbleLevels, particleUpgradesLeft, vialLevels } = alchemy;
  const age = useTickingAge(savedAt);
  return (
    <section className="rounded-[5px] border border-border bg-panel p-3 font-mono">
      <div className="grid grid-cols-2 gap-2">
        <Tile
          label="Particle upgrades left today"
          value={
            particleUpgradesLeft === null
              ? UNKNOWN
              : String(particleUpgradesLeft)
          }
        />
        <Tile
          label="Bubbles at 90% or more of their highest value"
          value={highText(flatLevels(bubbleLevels))}
        />
        <Tile
          label={
            alchemy.sigilsCharge === null
              ? "Next Sigil tier, if lab bonus 12 is on"
              : "Next Sigil tier"
          }
          value={nextTierText(sigilRows(alchemy))}
        />
        <Tile
          label={`Vials at ${HIGHEST_VIAL}`}
          value={highestVials(vialLevels)}
        />
      </div>
      <div className="mt-2 text-[10.5px] text-text-dim">
        {age === null
          ? "as of the Save, age unknown"
          : `as of the Save, ${fmtAge(Math.max(0, age))}`}
        {older && ` · ${PLANNING}`}
      </div>
    </section>
  );
};

/** Bubbles that asked for something else than the app worked out. */
const PricesOff = ({ off }: { off: readonly AlchemyPriceOff[] }) => (
  <Alert className="mb-0" tone="warn">
    The game's price was not the one worked out, so nothing was bought there
    today. Start it again to have another try
    {off.map(({ bubble, shown, worked }) => (
      <div key={bubble}>
        {bubbleAt(bubble) && bubbleLabel(bubbleAt(bubble)!)}: the game asks{" "}
        {shown}, worked out {worked}
      </div>
    ))}
  </Alert>
);

/** Shown until it is read. */
const PicksGone = ({ onRead }: { onRead: () => void }) => (
  <Alert className="mb-0 flex items-center justify-between gap-3">
    <span>
      The Bubbles you picked for upgrades are no longer used. The Bubble goals
      take their place: they are under Particle upgrades
    </span>
    <SmBtn onClick={onRead}>ok</SmBtn>
  </Alert>
);

type GameProps = {
  /** The button that runs a row's job once. */
  buttons?: Partial<Record<RowKey, ReactNode>>;
  auto?: AutoView;
  /** Starts and stops Alchemy Auto. */
  autoButton?: ReactNode;
  pricesOff?: readonly AlchemyPriceOff[];
  /** With Bubbles picked in an older version: forgets them. */
  onPicksGone?: () => void;
};

const NO_BUTTONS: NonNullable<GameProps["buttons"]> = {};

/** The page of a state. */
export const AlchemyView = ({
  savedAt = null,
  opened = "particles",
  buttons = NO_BUTTONS,
  auto = NO_AUTO,
  autoButton,
  pricesOff = [],
  onPicksGone,
  ...props
}: ViewProps &
  GameProps & {
    savedAt?: number | null;
    /** The row open at first. */
    opened?: RowKey | null;
  }) => {
  const [open, setOpen] = useState(opened);
  const { alchemy, state } = props;
  return (
    <div className="flex flex-col gap-3">
      <Head
        alchemy={alchemy}
        older={state.kind === "ready" && state.older}
        savedAt={savedAt}
      />
      {state.kind === "failed" && (
        <Alert className="mb-0" tone="warn">
          The day could not be planned from this Save
        </Alert>
      )}
      {onPicksGone && <PicksGone onRead={onPicksGone} />}
      {pricesOff.length > 0 && <PricesOff off={pricesOff} />}
      <AutoPanel auto={auto} button={autoButton} />
      <LeftToYou alchemy={alchemy} state={state} />
      <div className="overflow-hidden rounded-[5px] border border-border bg-panel">
        {ROWS.map(({ key, title, text, detail }) => {
          const isOpen = open === key;
          const { now, more, isIdle } = text(props);
          return (
            <section
              className="border-b border-border-soft last:border-b-0"
              data-row={key}
              key={key}
            >
              <div className="flex items-start">
                <button
                  aria-expanded={isOpen}
                  className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2 text-left font-mono hover:bg-surface"
                  onClick={() => setOpen(isOpen ? null : key)}
                  type="button"
                >
                  <span className="w-3 shrink-0 text-[12px] text-text-muted">
                    {isOpen ? "▾" : "▸"}
                  </span>
                  <span className="w-[135px] shrink-0 text-[12px] text-foreground">
                    {title}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[12px] ${isIdle ? "text-text-dim" : "text-foreground"}`}
                    >
                      {now}
                    </span>
                    {more !== "" && (
                      <span className="block text-[10.5px] leading-[1.5] text-text-dim">
                        {more}
                      </span>
                    )}
                  </span>
                </button>
                {buttons[key] && (
                  <div className="shrink-0 px-3 py-2">{buttons[key]}</div>
                )}
              </div>
              <RowSwitch auto={auto} job={jobOf(key)} />
              {isOpen && (
                <div className="border-t border-border-soft bg-panel-2/40 px-4 py-3 font-mono">
                  {detail(props)}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <PastCycles sessions={auto.sessions} />
    </div>
  );
};

export const AlchemyPage = ({
  alchemy,
  ...rest
}: Omit<ViewProps, "alchemy" | "state"> &
  GameProps & {
    alchemy: AlchemyData | null;
    savedAt?: number | null;
  }) => {
  const state = useDay(alchemy, rest.settings);
  return alchemy === null ? (
    <Alert>no Alchemy to show: no Save yet, or one that cannot be read</Alert>
  ) : (
    <AlchemyView {...rest} alchemy={alchemy} state={state} />
  );
};
