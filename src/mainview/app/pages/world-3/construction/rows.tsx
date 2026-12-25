// The page's rows, one per job of Construction Auto, in the order it plays
// them (#478), each with its switch and the button that runs it once. A row
// opens to its detail, one at a time.
import type { ReactNode } from "react";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import type { ConstructionJob, Verdicts } from "@/shared/construction/due";
import { dueWords } from "@/shared/construction/due-words";
import { BOARD_PLACES, EMPTY, SIDE_FROM } from "@/shared/construction/rules";
import { DueText } from "../../world-7/research/due-line";
import type { AutoView } from "./auto-view";
import { BoardDetail, type Planned } from "./board";
import { BoardAction, type BoardButton } from "./board-action";
import { BuildingsDetail } from "./buildings";
import { BuildingsAction, type BuildingsButton } from "./buildings-action";
import { CollectDetail } from "./collect";
import { CollectAction } from "./collect-action";
import { FlagsDetail } from "./flags";
import { FlagsAction } from "./flags-action";
import { flagsMore, flagsText } from "./flags-words";
import type { ConstructionGlance } from "./glance";
import {
  buildingsMore,
  buildingsText,
  collectMore,
  collectText,
  trashMore,
  trashText,
} from "./jobs-words";
import { boardPlanText, NO_PLAN } from "./plan-words";
import { TrashDetail } from "./trash";
import { TrashAction, type TrashButton } from "./trash-action";
import { count, SIDE_COLUMNS_LOCKED } from "./words";

export type RowKey = ConstructionJob;

/** The buttons of the rows that have one. */
export type RowButtons = {
  buildings?: BuildingsButton;
  flags?: ReactNode;
  trash?: TrashButton;
  board?: BoardButton;
  collect?: ReactNode;
};

const NO_BUTTONS: RowButtons = {};

type Row = {
  key: RowKey;
  title: string;
  now: (glance: ConstructionGlance, planned: Planned) => string;
  more: (glance: ConstructionGlance, planned: Planned) => string;
  /** The row's button and what a press does, in view also while it is closed. */
  action?: (
    glance: ConstructionGlance,
    buttons: RowButtons,
    planned: Planned
  ) => ReactNode;
  detail: (
    glance: ConstructionGlance,
    planned: Planned,
    pointed: number | null
  ) => ReactNode;
};

const boardText = ({ cogs, today }: ConstructionGlance): string => {
  const ids = today.layout.slice(0, BOARD_PLACES).filter((id) => id !== EMPTY);
  const characters = ids.filter((id) => cogs.cogs[id]?.kind === "player");
  return ids.length === 0
    ? "No Cog lies on the Cog board"
    : `${count(ids.length, "Cog lies", "Cogs lie")} on the Cog board, ${characters.length === 0 ? "none of them a character" : `${count(characters.length, "character")} among them`}`;
};

const boardMore = ({
  atLeast,
  sideColumnsOpen,
  today,
}: ConstructionGlance): string => {
  const small = today.layout
    .slice(SIDE_FROM)
    .filter((id) => id !== EMPTY).length;
  return [
    sideColumnsOpen === false
      ? SIDE_COLUMNS_LOCKED
      : `${count(small, "Small cog")} in the Side columns`,
    atLeast.buildRate ? "some Cogs cannot be read" : "",
  ]
    .filter((part) => part !== "")
    .join(" · ");
};

const ROWS: readonly Row[] = [
  {
    key: "buildings",
    title: "Buildings",
    now: buildingsText,
    more: buildingsMore,
    action: (glance, { buildings }) =>
      buildings && <BuildingsAction button={buildings} glance={glance} />,
    detail: (glance) => <BuildingsDetail glance={glance} />,
  },
  {
    key: "flags",
    title: "Flags",
    now: flagsText,
    more: (glance, { plan }) => flagsMore(glance, plan),
    action: (glance, { flags }) =>
      flags && <FlagsAction button={flags} glance={glance} />,
    detail: (glance, { plan }) => <FlagsDetail glance={glance} plan={plan} />,
  },
  {
    key: "trash",
    title: "Trash",
    now: (glance, { plan }) => trashText(glance, plan),
    more: trashMore,
    action: (glance, { trash }, { goal, plan }) =>
      trash && (
        <TrashAction button={trash} glance={glance} goal={goal} plan={plan} />
      ),
    detail: (glance, { plan }) => <TrashDetail glance={glance} plan={plan} />,
  },
  {
    key: "board",
    title: "Cog board",
    now: (glance, { plan }) => boardPlanText(plan)?.now ?? boardText(glance),
    more: (glance, { plan }) =>
      boardPlanText(plan)?.more ??
      `${plan.kind === "planning" ? "planning…" : plan.kind === "ready" ? "" : NO_PLAN[plan.kind]} · ${boardMore(glance)}`,
    action: (glance, { board }, { flagsStay, goal, laying, plan }) =>
      board && (
        <BoardAction
          button={board(goal, flagsStay)}
          glance={glance}
          laying={laying}
          plan={plan}
        />
      ),
    detail: (glance, planned, pointed) => (
      <BoardDetail glance={glance} planned={planned} pointed={pointed} />
    ),
  },
  {
    key: "collect",
    title: "Collect",
    now: collectText,
    more: collectMore,
    action: (glance, { collect }) =>
      collect && <CollectAction button={collect} glance={glance} />,
    detail: (glance) => <CollectDetail glance={glance} />,
  },
];

/** What it means for the others when a job is the player's. */
const OFF_TEXTS: Record<ConstructionJob, string> = {
  buildings: "you do this: Construction Auto takes the levels as they are",
  flags: "you do this: the plan counts on the Flags where they stand",
  trash: "you do this: Construction Auto trashes nothing",
  board: "you do this: Construction Auto moves no Cog on the Cog board",
  collect: "you do this: Construction Auto collects nothing",
};

export const Rows = ({
  auto,
  glance,
  planned,
  verdicts,
  open,
  onOpen,
  pointed,
  buttons = NO_BUTTONS,
}: {
  auto: AutoView;
  glance: ConstructionGlance;
  planned: Planned;
  verdicts: Verdicts;
  open: RowKey | null;
  onOpen: (row: RowKey | null) => void;
  pointed: number | null;
  buttons?: RowButtons;
}) => (
  <div className="overflow-hidden rounded-[5px] border border-border bg-panel">
    {ROWS.map(({ key, title, now, more, action, detail }) => {
      const isOpen = open === key;
      return (
        <section
          className="border-b border-border-soft last:border-b-0"
          data-row={key}
          key={key}
        >
          <button
            aria-expanded={isOpen}
            className="flex w-full items-start gap-2 px-3 py-2.5 text-left font-mono hover:bg-surface"
            onClick={() => onOpen(isOpen ? null : key)}
            type="button"
          >
            <span className="w-3 shrink-0 text-[12px] text-text-muted">
              {isOpen ? "▾" : "▸"}
            </span>
            <span className="w-[90px] shrink-0 text-[12px] text-foreground">
              {title}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] text-foreground">
                {now(glance, planned)}
              </span>
              <span className="block text-[10.5px] leading-[1.5] text-text-dim">
                {more(glance, planned)}
              </span>
              <DueText {...dueWords(verdicts[key])} />
            </span>
          </button>
          <TermCheckbox
            checked={auto.switches[key]}
            className="px-3 pb-2 pl-[33px]"
            label={
              <span className="text-[10.5px] text-text-dim">
                {auto.switches[key]
                  ? "Construction Auto does this"
                  : OFF_TEXTS[key]}
              </span>
            }
            onChange={(on) => auto.onSwitch(key, on)}
          />
          {action?.(glance, buttons, planned)}
          {isOpen && (
            <div className="border-t border-border-soft bg-panel-2/40 px-4 py-3">
              {detail(glance, planned, pointed)}
            </div>
          )}
        </section>
      );
    })}
  </div>
);
