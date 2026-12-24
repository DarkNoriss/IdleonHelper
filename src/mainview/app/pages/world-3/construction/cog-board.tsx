// The Cog board with both Side columns and the Flags, as in the game. Pointing
// at a place says what lies there and lights up what it boosts.
import { useState } from "react";
import { cn } from "@/lib/utils";
import { placeText } from "@/shared/construction/place-words";
import {
  BOARD_PLACES,
  type RuleCog,
  SIDE_FROM,
} from "@/shared/construction/rules";
import {
  characterName,
  cogAt,
  litPlaces,
  placeLabel,
  placeWords,
  SHAPES,
  smallTier,
  squareOf,
} from "./cog-words";
import type { ConstructionGlance, LaidBoard, LockGlance } from "./glance";
import { changeText } from "./plan-words";
import { SIDE_COLUMNS_LOCKED, SIDE_COLUMNS_UNKNOWN } from "./words";

const LOOKS: Partial<Record<RuleCog["kind"], string>> = {
  player: "border-primary bg-primary/25 text-primary",
  jewel: "border-info/60 bg-info/10",
  yang: "border-amber/70 bg-amber/15",
  yin: "border-[#b58adf]/70 bg-[#b58adf]/15",
  unknown: "border-warn bg-surface text-warn",
};

const RATE_TONES = {
  buildRate: "text-amber",
  constructionExp: "text-info",
  flaggyRate: "text-success",
} as const;

const Boost = ({ cog }: { cog: RuleCog }) => {
  const { boosts, shape } = cog;
  // Yang alone has two, and its EXP boost is the higher one.
  const rate = (["constructionExp", "buildRate", "flaggyRate"] as const).reduce(
    (most, one) => (boosts[one] > boosts[most] ? one : most)
  );
  const flags = boosts.flags > boosts[rate];
  return (
    <>
      <span className="text-[11px] leading-none text-text-dim">
        {shape !== "none" && SHAPES[shape].sign}
      </span>
      <span
        className={cn(
          "text-[9.5px] leading-none font-bold",
          flags ? "text-foreground" : RATE_TONES[rate]
        )}
      >
        {flags && "⚑"}
        {Math.round(flags ? boosts.flags : boosts[rate])}
      </span>
    </>
  );
};

const CogFace = ({ cog, joined }: { cog: RuleCog; joined: boolean }) => {
  if (cog.kind === "player") {
    return (
      <span className="truncate px-0.5 text-[9.5px] font-bold">
        {characterName(cog)}
      </span>
    );
  }
  if (cog.kind === "yin") {
    return <span className="text-[10px]">{joined ? "▣" : "yin"}</span>;
  }
  if (cog.small) {
    return (
      <span className={cn("text-[10px] font-bold", RATE_TONES[cog.small.rate])}>
        T{smallTier(cog)}
      </span>
    );
  }
  if (Object.values(cog.boosts).some((boost) => boost > 0)) {
    return <Boost cog={cog} />;
  }
  if (!cog.known) {
    return "?";
  }
  return (
    <span className="text-[9px] text-text-dim">
      {cog.own.boardExp > 0 ? `+${Math.round(cog.own.boardExp)}` : "·"}
    </span>
  );
};

const LockFace = ({ lock }: { lock: LockGlance }) => (
  <span className={cn("text-[9.5px]", lock.full && "font-bold text-warn")}>
    {lock.hasFlag && "⚑"}
    {lock.full ? "full" : lock.hasFlag ? "" : "lock"}
  </span>
);

const LEGEND: readonly { sign: string; tone?: string; words: string }[] = [
  { sign: "arrow", words: "the shape a Cog boosts" },
  { sign: "31", tone: "font-bold text-amber", words: "build rate %" },
  { sign: "31", tone: "font-bold text-info", words: "EXP %" },
  { sign: "31", tone: "font-bold text-success", words: "Flaggy rate %" },
  { sign: "+60", words: "only EXP % for every character" },
  { sign: "▣", words: "Excogia" },
  { sign: "T7", words: "Small cog, tier 7" },
  { sign: "⚑", words: "Flag" },
];
const CHANGED = {
  sign: "bright",
  tone: "ring-1 ring-primary px-0.5",
  words: "what the plan changes",
};

/** `pointed` is the place whose words show at first, by its index in `CogO`. */
export const CogBoard = ({
  glance,
  laid,
  pointed = null,
  withChanges = false,
}: {
  glance: ConstructionGlance;
  laid: LaidBoard;
  pointed?: number | null;
  /** Marks the places where another Cog lies today. */
  withChanges?: boolean;
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const [kept, setKept] = useState<number | null>(pointed);
  const shown = hovered ?? kept;
  const locks = new Map(glance.locks.map((lock) => [lock.place, lock]));
  const unread = new Set(glance.unreadLocks);
  const lit = new Set(shown === null ? [] : litPlaces(glance, laid, shown));

  const cell = (place: number) => {
    const lock = locks.get(place);
    const cog = cogAt(glance, laid, place);
    const changed =
      withChanges && laid.layout[place] !== glance.today.layout[place];
    return (
      <button
        aria-label={placeLabel(placeWords(glance, laid, place), place)}
        aria-pressed={kept === place}
        className={cn(
          "flex min-w-0 items-center justify-center gap-[3px] overflow-hidden rounded-[2px] border font-mono",
          place < BOARD_PLACES ? "h-[36px]" : "min-h-0",
          lock || unread.has(place)
            ? "border-dashed border-border bg-background text-text-muted"
            : cog
              ? (LOOKS[cog.kind] ?? "border-border bg-surface")
              : "border-border-soft bg-panel-2",
          lit.has(place) && "border-foreground/60 bg-foreground/20",
          changed && "ring-1 ring-primary ring-inset",
          withChanges && !changed && "opacity-45",
          shown === place && "outline-2 outline-foreground"
        )}
        data-changed={changed ? "" : undefined}
        data-flag={lock?.hasFlag ? "" : undefined}
        data-lit={lit.has(place) ? "" : undefined}
        data-lock={lock ? (lock.full ? "full" : "locked") : undefined}
        data-place={place}
        key={place}
        onBlur={() => setHovered(null)}
        onClick={() => setKept(kept === place ? null : place)}
        onFocus={() => setHovered(place)}
        onMouseEnter={() => setHovered(place)}
        onMouseLeave={() => setHovered(null)}
        type="button"
      >
        {lock ? (
          <LockFace lock={lock} />
        ) : cog ? (
          <CogFace cog={cog} joined={squareOf(laid, place) !== null} />
        ) : (
          unread.has(place) && "?"
        )}
      </button>
    );
  };
  const column = (from: number) => (
    <div className="grid w-[36px] shrink-0 grid-rows-12 gap-[2px]">
      {Array.from({ length: 12 }, (_, k) => cell(from + k))}
    </div>
  );
  const words = shown === null ? null : placeWords(glance, laid, shown);
  const withColumns = glance.sideColumnsOpen !== false;

  return (
    <div className="flex flex-col gap-2">
      {glance.sideColumnsOpen !== true && (
        <p className="font-mono text-[11px] text-text-dim">
          {withColumns ? SIDE_COLUMNS_UNKNOWN : SIDE_COLUMNS_LOCKED}.
        </p>
      )}
      <div className="flex gap-2">
        {withColumns && column(SIDE_FROM)}
        <div className="grid flex-1 grid-cols-12 gap-[2px]">
          {Array.from({ length: BOARD_PLACES }, (_, place) => cell(place))}
        </div>
        {withColumns && column(SIDE_FROM + 12)}
      </div>
      <p
        className="min-h-[64px] rounded-[3px] border border-border-soft bg-panel-2 px-2 py-1.5 font-mono text-[11px] leading-[1.5] text-text-dim"
        data-words
      >
        {words === null || shown === null ? (
          "Point at a place: what lies there, what it does, and which places it boosts. A click keeps it."
        ) : (
          <>
            <b className="text-foreground">{words.name}.</b>{" "}
            <span className="text-text-muted">({placeText(shown)})</span>{" "}
            {words.text}
            {words.warning && (
              <span className="text-warn"> {words.warning}</span>
            )}
            {withChanges && (
              <span className="text-primary">
                {" "}
                {changeText(glance, laid, shown)}
              </span>
            )}
          </>
        )}
      </p>
      <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-text-dim">
        {[...LEGEND, ...(withChanges ? [CHANGED] : [])].map(
          ({ sign, tone, words: meaning }) => (
            <span key={meaning}>
              <span className={tone}>{sign}</span>: {meaning}
            </span>
          )
        )}
      </div>
    </div>
  );
};
