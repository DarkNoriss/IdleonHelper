import { useState } from "react";
import { Alert } from "@/components/terminal/alert";
import { useTickingAge } from "@/hooks/use-ticking-age";
import { fmtAge } from "@/lib/format-age";
import { cn } from "@/lib/utils";
import type { Rates } from "@/shared/construction/rules";
import { CogKinds } from "./cog-kinds";
import { type ConstructionGlance, hasCogs } from "./glance";
import { LeftToYou } from "./left-to-you";
import { type RowButtons, type RowKey, Rows } from "./rows";
import { type GlanceState, useGlance } from "./use-glance";
import { amount, RATE_NAMES } from "./words";

const TILES: readonly [rate: keyof Rates, tone: string][] = [
  ["buildRate", "text-amber"],
  ["constructionExp", "text-info"],
  ["flaggyRate", "text-success"],
];

/** What makes a rate only the least it can be. */
const unknownPart = (
  { atLeast, cogs }: ConstructionGlance,
  rate: keyof Rates
): string | null =>
  !atLeast[rate]
    ? null
    : atLeast.buildRate
      ? "some Cogs cannot be read"
      : cogs.unknown.gemFlaggyRate
        ? "the gem shop's part is unknown"
        : null;

const Head = ({
  glance,
  newer,
}: {
  glance: ConstructionGlance;
  newer: boolean;
}) => {
  const age = useTickingAge(glance.savedAt);
  return (
    <section className="rounded-[5px] border border-border bg-panel p-3 font-mono">
      <div className="grid grid-cols-3 gap-2">
        {TILES.map(([rate, tone]) => {
          const missing = unknownPart(glance, rate);
          return (
            <div
              className="rounded-[4px] border border-border-soft bg-panel-2 px-2.5 py-1.5"
              data-rate={rate}
              key={rate}
            >
              <div className="text-[10px] text-text-dim">
                {RATE_NAMES[rate]}, per hour
              </div>
              <div className={cn("text-[15px] font-bold", tone)}>
                {missing !== null && (
                  <span className="text-[11px] font-normal">at least </span>
                )}
                {amount(glance.today.rates[rate])}
              </div>
              {missing !== null && (
                <div className="text-[10px] text-text-dim">{missing}</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[10.5px] text-text-dim">
        {age === null
          ? "as of the Save, age unknown"
          : `as of the Save, written ${fmtAge(Math.max(0, age))} by the game's clock`}
        {newer && " · reading a newer one…"}
      </div>
    </section>
  );
};

const LOCKED =
  "The character played last has not opened the way to World 3 yet, the portal out of World 2's town, and the Codex opens Construction only after that";

const MESSAGES: Record<Exclude<GlanceState["kind"], "ready">, string> = {
  "no-save": "no Save yet: sign in to sync one",
  reading: "reading Construction from the Save…",
  failed: "Construction could not be read from this Save",
  "no-construction": "this Save holds no Construction",
};

/** The Construction page of a state; `opened` is the row open at first and
 *  `pointed` the place of its board whose words show. */
export const ConstructionView = ({
  state,
  opened = "board",
  pointed = null,
  buttons,
}: {
  state: GlanceState;
  opened?: RowKey | null;
  pointed?: number | null;
  buttons?: RowButtons;
}) => {
  const [open, setOpen] = useState<RowKey | null>(opened);
  if (state.kind !== "ready") {
    return (
      <>
        <Alert className="mb-0">{MESSAGES[state.kind]}</Alert>
        <CogKinds />
      </>
    );
  }
  const { glance, newer } = state;
  if (glance.open === false && !hasCogs(glance)) {
    return (
      <>
        <Alert className="mb-0">Construction is locked. {LOCKED}.</Alert>
        <CogKinds />
      </>
    );
  }
  return (
    <>
      <Head glance={glance} newer={newer} />
      {glance.open !== true && (
        <Alert className="mb-0" tone="warn">
          {glance.open === null
            ? "The Save does not say whether Construction is open to the character played last"
            : LOCKED}
          .
        </Alert>
      )}
      <LeftToYou glance={glance} />
      <Rows
        buttons={buttons}
        glance={glance}
        onOpen={setOpen}
        open={open}
        pointed={pointed}
      />
      <CogKinds />
    </>
  );
};

/** The Construction page of a Save's text; "" for no Save. */
export const ConstructionPage = ({
  rawJson,
  buttons,
}: {
  rawJson: string;
  buttons?: RowButtons;
}) => <ConstructionView buttons={buttons} state={useGlance(rawJson)} />;
