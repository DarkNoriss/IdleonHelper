import { type ReactNode, useMemo } from "react";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { TermInput } from "@/components/terminal/term-input";
import { TermSelect } from "@/components/terminal/term-select";
import { fmtAge } from "@/lib/format-age";
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import { cn } from "@/lib/utils";
import {
  type AnswerSource,
  type MustHaveRow,
  mustHaveRows,
  type NextSteps,
  nextUpgrade,
  saveBoard,
  savedCookTier,
} from "@/shared/sushi/next-steps";
import { emptySlots, stationModelFromSave } from "@/shared/sushi/optimizer";
import {
  validCookRateBudget,
  withCookRateBudget,
} from "@/shared/sushi/settings";
import { shopMetrics } from "@/shared/sushi/upgrades";
import type { SushiPriority, SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { type DoublersState, DoublersPanel } from "./doublers-panel";
import { Panel } from "./panel";
import { SushiBoard } from "./sushi-board";

export type AdvisorSettings = Required<SushiSettings>;

type AdvisorProps = {
  station: SushiStationData | null;
  /**
   * What to do next in the Station (`nextSteps`), planned off the render
   * (#205); null until the first plan lands.
   */
  plan: NextSteps | null;
  /** A newer plan is on its way: the one shown is for an older Save or settings. */
  planning?: boolean;
  /** How old the Save is, in ms; null when unknown. */
  saveAgeMs: number | null;
  settings: AdvisorSettings;
  onSettings: (patch: Partial<AdvisorSettings>) => void;
  /** The Doubler ranking, worked out off the render (#383). */
  doublers: DoublersState;
  /** The page's Script buttons. */
  buttons?: ReactNode;
};

const PRIORITY_OPTIONS: { value: SushiPriority; label: string }[] = [
  { value: "auto", label: "Auto (Progress)" },
  { value: "push-tier", label: "Push tier" },
  { value: "combo-record", label: "Combo record" },
];

/** What each Priority does, without Heat of the East Wind and with it (ADR
 *  0121). */
const PRIORITY_NOTES: Record<SushiPriority, string> = {
  auto: "the Merges worth the most Progress; with Heat of the East Wind, the highest pair first",
  "push-tier":
    "the highest Tier first; with Heat of the East Wind as Auto, but pairs above the Tier limit Merge before each Burst, and each Burst is played to its end",
  "combo-record":
    "the highest Combo first, with Combo Meter; with Heat of the East Wind it Merges as Auto does",
};

const SourceChip = ({ source, age }: { source: AnswerSource; age: string }) => (
  <span
    className={cn(
      "rounded-sm border px-1 text-[8.5px] tracking-[0.5px] whitespace-nowrap uppercase",
      source === "save"
        ? "border-border-soft text-text-dim"
        : "border-warn text-warn"
    )}
    title={
      source === "save"
        ? `from the Save alone, ${age}`
        : `the Script reads this from the screen when it runs; shown here as of the Save, ${age}`
    }
  >
    {source}
  </span>
);

const SettingsPanel = ({
  settings,
  onSettings,
}: {
  settings: AdvisorSettings;
  onSettings: (patch: Partial<AdvisorSettings>) => void;
}) => (
  <Panel title="settings that change the steps above">
    <div className="flex flex-col gap-2 px-3 py-2.5 font-mono text-[11px]">
      <TermCheckbox
        checked={settings.letScriptPickCookTier}
        label="Let the script pick the Cook tier"
        onChange={(v) => onSettings({ letScriptPickCookTier: v })}
      />
      <TermCheckbox
        checked={settings.letAutoSetFires}
        label="Let the script set Fires"
        onChange={(v) => onSettings({ letAutoSetFires: v })}
      />
      <div className="flex items-center gap-2">
        <span className="w-[110px] text-text-dim">priority</span>
        <div className="w-[170px]">
          <TermSelect
            onChange={(v) => onSettings({ priority: v as SushiPriority })}
            options={PRIORITY_OPTIONS}
            value={settings.priority}
          />
        </div>
      </div>
      <span className="text-text-muted">
        {PRIORITY_NOTES[settings.priority]}
      </span>
      <div className="flex items-center gap-2">
        <span className="w-[110px] text-text-dim">bucks reserve</span>
        <div className="w-[70px]">
          <TermInput
            onChange={(v) => {
              const n = Number(v);
              onSettings({ reserveHours: Number.isFinite(n) && n > 0 ? n : 0 });
            }}
            value={String(settings.reserveHours)}
          />
        </div>
        <span className="text-text-muted">hours of income</span>
      </div>
      <TermCheckbox
        checked={settings.limitGameWindow}
        label="Limit the time Cook holds the Game window (a PC you also use)"
        onChange={(v) => onSettings({ limitGameWindow: v })}
      />
      {settings.limitGameWindow ? (
        <div className="flex items-center gap-2">
          <span className="w-[110px] text-text-dim">Cook rate budget</span>
          <div className="w-[70px]">
            <TermInput
              onChange={(v) => {
                const n = Number(v);
                onSettings({ cookRateBudget: validCookRateBudget(n) });
              }}
              value={String(settings.cookRateBudget)}
            />
          </div>
          <span className="text-text-muted">
            Cooks an hour; Cook does not wait for more fuel
          </span>
        </div>
      ) : (
        <span className="text-text-muted">
          no Cook rate budget: under the Fill hold Cook stays in the station
          while the fuel for the next sushi comes within a minute
        </span>
      )}
    </div>
  </Panel>
);

const mustHaveText = (row: MustHaveRow): string =>
  row.state === "owned"
    ? "owned"
    : row.state === "locked"
      ? `locked: needs Research ${row.research}`
      : row.switchTo === undefined
        ? "unlocked"
        : `unlocked on character ${row.switchTo + 1} (Research ${row.research}): switch to it`;

const UpgradePanel = ({
  station,
  settings,
  age,
}: {
  station: SushiStationData;
  settings: SushiSettings;
  age: string;
}) => {
  const next = useMemo(
    () =>
      nextUpgrade(withCookRateBudget(station, settings), {
        reserveHours: settings.reserveHours ?? 0,
      }),
    [station, settings]
  );
  const rows = useMemo(() => mustHaveRows(station), [station]);
  return (
    <Panel aside={<SourceChip age={age} source="save" />} title="next upgrade">
      <div className="flex flex-col gap-2 px-3 py-2.5 font-mono">
        {next === null ? (
          <div className="text-[12px] text-text-dim">
            nothing in the shop adds bucks, Progress, Knowledge, Slots, Plates,
            cheaper upgrades, Shakers or fuel cap
          </div>
        ) : (
          <div>
            <div
              className={cn(
                "text-[12px]",
                next.pick.mustHave ? "text-primary" : "text-foreground"
              )}
            >
              {next.pick.name} Lv {next.pick.level}
              <span className="text-text-dim">
                {" "}
                · {notateNumber(next.pick.cost)} bucks ·{" "}
                {next.affordableInHours === 0
                  ? "affordable now"
                  : `affordable in ${formatDurationHours(next.affordableInHours)}`}
              </span>
            </div>
            <div className="text-[10.5px] leading-[1.5] text-text-dim">
              because {next.reason}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-0.5 border-t border-border-soft pt-2 text-[10.5px]">
          <span className="text-[9.5px] tracking-[0.6px] text-text-muted uppercase">
            must-have upgrades
          </span>
          {rows.map((row) => (
            <span
              className={cn(
                row.state === "owned"
                  ? "text-success"
                  : row.state === "unlocked"
                    ? "text-warn"
                    : "text-text-muted"
              )}
              key={row.id}
            >
              {row.state === "owned"
                ? "✓"
                : row.state === "unlocked"
                  ? "○"
                  : "·"}{" "}
              {row.name}{" "}
              <span className="text-text-dim">— {mustHaveText(row)}</span>
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
};

/**
 * The Sushi Station Advisor (#219, #240): what to do next with the
 * reasons, the settings that change them, the next upgrade and the Board
 * from the Save. It reads the Save alone and clicks nothing.
 */
export const Advisor = ({
  station,
  plan,
  planning = false,
  saveAgeMs,
  settings,
  onSettings,
  doublers,
  buttons,
}: AdvisorProps) => {
  const now = useMemo(
    () => (station === null ? null : saveBoard(station)),
    [station]
  );
  const strip = useMemo(() => {
    if (station === null || now === null) {
      return null;
    }
    const model = stationModelFromSave(station);
    const owned = now.positions.filter((p) => p.kind === "slot").length;
    return {
      bucksPerHour: shopMetrics(station).bucksPerHour(station.upgradeLevels),
      fuelCap: model.fuelCap,
      used: owned - emptySlots(now),
      owned,
      cookTier: savedCookTier(station),
    };
  }, [station, now]);

  if (station === null || now === null || strip === null) {
    return (
      <div className="rounded-[5px] border border-border bg-panel p-4 text-center font-mono text-[11px] text-text-dim">
        no sushi station data — load your save first via the cloudsave page
      </div>
    );
  }

  const age = saveAgeMs === null ? "age unknown" : fmtAge(saveAgeMs);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[5px] border border-border bg-panel px-3 py-2">
        <div className="flex flex-wrap gap-1.5">{buttons}</div>
        <div className="ml-auto flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-text-dim">
          <span>
            bucks <b className="text-amber">{notateNumber(station.bucks)}</b> (+
            {notateNumber(strip.bucksPerHour)}/h)
          </span>
          <span>
            fuel{" "}
            <b className="text-foreground">
              {notateNumber(station.fuelCurrent)}
            </b>{" "}
            / {notateNumber(strip.fuelCap)}
          </span>
          <span>
            Slots {strip.used}/{strip.owned}
          </span>
          <span>Cook tier {strip.cookTier}</span>
        </div>
      </div>

      <Panel
        aside={
          plan === null
            ? planning
              ? "planning…"
              : "no plan"
            : planning
              ? `replanning for the Save, ${age}…`
              : `as of the Save, ${age}`
        }
        title="what to do next"
      >
        {plan === null && (
          <div className="px-3 py-2 font-mono text-[11px] text-text-dim">
            {planning
              ? "planning the next steps…"
              : "could not plan the next steps: see the logs page"}
          </div>
        )}
        <ol className="flex flex-col">
          {(plan?.steps ?? []).map((step, i) => (
            <li
              className={cn(
                "flex gap-3 border-b border-border-soft px-3 py-2 font-mono last:border-b-0",
                step.youDoThis && "opacity-45"
              )}
              data-you-do-this={step.youDoThis}
              key={step.kind}
            >
              <span className="w-4 text-[12px] text-text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2 text-[12px] text-foreground">
                  <span>
                    {step.decision}
                    {step.youDoThis && (
                      <span className="ml-2 text-[9.5px] text-text-muted">
                        (you do this)
                      </span>
                    )}
                  </span>
                  <span className="ml-auto flex shrink-0 gap-1">
                    {step.sources.map((s) => (
                      <SourceChip age={age} key={s} source={s} />
                    ))}
                  </span>
                </div>
                <div className="text-[10.5px] leading-[1.5] break-words text-text-dim">
                  because {step.reason}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Panel>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <SettingsPanel onSettings={onSettings} settings={settings} />
        <UpgradePanel age={age} settings={settings} station={station} />
      </div>

      <DoublersPanel age={age} state={doublers} station={station} />

      <Panel title="board">
        <div className="px-3 py-2.5">
          <SushiBoard
            changed={plan?.changed ?? []}
            now={now}
            parked={plan?.parked ?? null}
          />
        </div>
      </Panel>
    </div>
  );
};
