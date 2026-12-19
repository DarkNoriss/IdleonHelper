import { type ComponentType, type ReactNode, useMemo } from "react";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { TermInput } from "@/components/terminal/term-input";
import { TermSelect } from "@/components/terminal/term-select";
import { fmtAge } from "@/lib/format-age";
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import { cn } from "@/lib/utils";
import type { CycleHistory } from "@/shared/sushi/knowledge-rate";
import {
  type AnswerSource,
  type MustHaveRow,
  mustHaveRows,
  nextSteps,
  nextUpgrade,
  savedCookTier,
} from "@/shared/sushi/next-steps";
import { emptySlots, stationModelFromSave } from "@/shared/sushi/optimizer";
import { shopMetrics } from "@/shared/sushi/upgrades";
import type {
  SushiPriority,
  SushiSettings,
  SushiUpgradeBuy,
} from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { SushiBoard } from "./sushi-board";

export type AdvisorSettings = Required<SushiSettings>;

/** What the page's mode buttons need from the Advisor's plan. */
export type AdvisorButtonsContext = {
  /** The `upgrade` mode's buy list: the buy step's levels in order. */
  readonly buys: SushiUpgradeBuy[];
  readonly windOwned: boolean;
};

type AdvisorProps = {
  station: SushiStationData | null;
  /** How old the Save is, in ms; null when unknown. */
  saveAgeMs: number | null;
  settings: AdvisorSettings;
  onSettings: (patch: Partial<AdvisorSettings>) => void;
  /** Auto's Cycle summaries of the last day: the Knowledge rate's Creations (#253); absent, it counts Cooks. */
  cycles?: CycleHistory;
  /** The mode buttons (they run Scripts, so the page supplies them). */
  buttons?: ComponentType<AdvisorButtonsContext>;
};

const PRIORITY_OPTIONS: { value: SushiPriority; label: string }[] = [
  { value: "auto", label: "Auto (Progress)" },
  { value: "push-tier", label: "Push tier" },
  { value: "combo-record", label: "Combo record" },
];

const HEAT_OF_THE_EAST_WIND = 29;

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
        : `Auto reads this from the screen when it runs; shown here as of the Save, ${age}`
    }
  >
    {source}
  </span>
);

const Panel = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <div className="rounded-[5px] border border-border bg-panel">
    <div className="flex items-center gap-2 border-b border-border-soft px-3 py-1.5 font-mono text-[10.5px] text-foreground">
      <span className="text-primary">#</span>
      {title}
      {aside && (
        <span className="ml-auto text-[10px] text-text-muted">{aside}</span>
      )}
    </div>
    {children}
  </div>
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
        checked={settings.letAutoBuyUpgrades}
        label="Let Auto buy upgrades"
        onChange={(v) => onSettings({ letAutoBuyUpgrades: v })}
      />
      <TermCheckbox
        checked={settings.letAutoSetFires}
        label="Let Auto set Fires"
        onChange={(v) => onSettings({ letAutoSetFires: v })}
      />
      <TermCheckbox
        checked={settings.letAutoUseShakers}
        label="Let Auto use Shakers"
        onChange={(v) => onSettings({ letAutoUseShakers: v })}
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
  reserveHours,
  cycles,
  age,
}: {
  station: SushiStationData;
  reserveHours: number;
  cycles: CycleHistory | undefined;
  age: string;
}) => {
  const next = useMemo(
    () => nextUpgrade(station, { reserveHours, cycles }),
    [station, reserveHours, cycles]
  );
  const rows = useMemo(() => mustHaveRows(station), [station]);
  return (
    <Panel aside={<SourceChip age={age} source="save" />} title="next upgrade">
      <div className="flex flex-col gap-2 px-3 py-2.5 font-mono">
        {next === null ? (
          <div className="text-[12px] text-text-dim">
            nothing in the shop adds bucks, Progress or Knowledge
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
 * The Sushi Station Advisor (#219, #240): Auto's next steps with their
 * reasons, the settings that change them, the next upgrade and the Board
 * from the Save. It reads the Save alone and clicks nothing.
 */
export const Advisor = ({
  station,
  saveAgeMs,
  settings,
  onSettings,
  cycles,
  buttons: Buttons,
}: AdvisorProps) => {
  const plan = useMemo(
    () => (station === null ? null : nextSteps({ station, settings, cycles })),
    [station, settings, cycles]
  );
  const strip = useMemo(() => {
    if (station === null || plan === null) {
      return null;
    }
    const model = stationModelFromSave(station);
    const owned = plan.now.positions.filter((p) => p.kind === "slot").length;
    return {
      bucksPerHour: shopMetrics(station).bucksPerHour(station.upgradeLevels),
      fuelCap: model.fuelCap,
      used: owned - emptySlots(plan.now),
      owned,
      cookTier: savedCookTier(station),
    };
  }, [station, plan]);

  if (station === null || plan === null || strip === null) {
    return (
      <div className="rounded-[5px] border border-border bg-panel p-4 text-center font-mono text-[11px] text-text-dim">
        no sushi station data — load your save first via the cloudsave page
      </div>
    );
  }

  const age = saveAgeMs === null ? "age unknown" : fmtAge(saveAgeMs);
  const windOwned = (station.upgradeLevels[HEAT_OF_THE_EAST_WIND] ?? 0) >= 1;
  const buys = plan.picks.flatMap((p) =>
    p.buys.map((b) => ({ position: b.position, id: b.id }))
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[5px] border border-border bg-panel px-3 py-2">
        <span className="font-mono text-[10.5px] text-text-muted">manual:</span>
        <div className="flex flex-wrap gap-1.5">
          {Buttons && <Buttons buys={buys} windOwned={windOwned} />}
        </div>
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

      <Panel aside={`as of the Save, ${age}`} title="what Auto would do next">
        <ol className="flex flex-col">
          {plan.steps.map((step, i) => (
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
                        (off in settings: you do this)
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
        <UpgradePanel
          age={age}
          cycles={cycles}
          reserveHours={settings.reserveHours}
          station={station}
        />
      </div>

      <Panel title="board">
        <div className="px-3 py-2.5">
          <SushiBoard
            changed={plan.changed}
            now={plan.now}
            parked={plan.parked}
          />
        </div>
      </Panel>
      {/* The Auto session panel (#254) goes here, under the Board. */}
    </div>
  );
};
