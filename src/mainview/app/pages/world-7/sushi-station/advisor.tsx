import { type ComponentType, useMemo } from "react";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { TermInput } from "@/components/terminal/term-input";
import { TermSelect } from "@/components/terminal/term-select";
import { fmtAge } from "@/lib/format-age";
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import { cn } from "@/lib/utils";
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import type { CycleHistory } from "@/shared/sushi/knowledge-rate";
import {
  type AnswerSource,
  type MustHaveRow,
  mustHaveRows,
  type NextSteps,
  nextUpgrade,
  saveBoard,
  seenByRun,
} from "@/shared/sushi/next-steps";
import { emptySlots, stationModelFromSave } from "@/shared/sushi/optimizer";
import {
  validCookRateBudget,
  withCookRateBudget,
} from "@/shared/sushi/settings";
import { shopMetrics } from "@/shared/sushi/upgrades";
import type {
  SushiPriority,
  SushiSettings,
  SushiUpgradeBuy,
} from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { type DoublersState, DoublersPanel } from "./doublers-panel";
import { LiveCyclePanel } from "./live-cycle-panel";
import { Panel } from "./panel";
import { receivedAtOf } from "./received-at";
import {
  type AutoSessionView,
  SessionPanel,
  SessionStrip,
} from "./session-panel";
import { SushiBoard } from "./sushi-board";

export type AdvisorSettings = Required<SushiSettings>;

/** What the page's mode buttons need from the Advisor's plan. */
export type AdvisorButtonsContext = {
  /** The `upgrade` mode's buy list: the buy step's levels in order. */
  readonly buys: SushiUpgradeBuy[];
  readonly windOwned: boolean;
  /** Auto's next steps are still being planned: the buy list is not known yet. */
  readonly planning: boolean;
};

type AdvisorProps = {
  station: SushiStationData | null;
  /**
   * Auto's next steps for the Station (`nextSteps`), planned off the render
   * (#205); null until the first plan lands.
   */
  plan: NextSteps | null;
  /** A newer plan is on its way: the one shown is for an older Save or settings. */
  planning?: boolean;
  /** How old the Save is, in ms; null when unknown. */
  saveAgeMs: number | null;
  settings: AdvisorSettings;
  onSettings: (patch: Partial<AdvisorSettings>) => void;
  /** Auto's Cycle summaries of the last day: the Knowledge rate's Creations (#253); absent, it counts Cooks. */
  cycles?: CycleHistory;
  /** The Doubler ranking, worked out off the render (#383). */
  doublers: DoublersState;
  /** The mode buttons (they run Scripts, so the page supplies them). */
  buttons?: ComponentType<AdvisorButtonsContext>;
  /** The Auto session view (#254): a status strip and the session panel. */
  session?: AutoSessionView;
};

const PRIORITY_OPTIONS: { value: SushiPriority; label: string }[] = [
  { value: "auto", label: "Auto (Progress)" },
  { value: "push-tier", label: "Push tier" },
  { value: "combo-record", label: "Combo record" },
];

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
      <TermCheckbox
        checked={settings.limitGameWindow}
        label="Limit Auto's time on the Game window (a PC you also use)"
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
            Cooks an hour; each Cycle gives the Game window back
          </span>
        </div>
      ) : (
        <span className="text-text-muted">
          no Cook rate budget: under the Fill hold Auto stays in the station and
          Cooks as the fuel comes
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
  cycles,
  age,
}: {
  station: SushiStationData;
  settings: SushiSettings;
  cycles: CycleHistory | undefined;
  age: string;
}) => {
  const next = useMemo(
    () =>
      nextUpgrade(withCookRateBudget(station, settings), {
        reserveHours: settings.reserveHours ?? 0,
        cycles,
        bestCombo: seenByRun(station, cycles, receivedAtOf(station)).bestCombo,
      }),
    [station, settings, cycles]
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
 * The Sushi Station Advisor (#219, #240): Auto's next steps with their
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
  cycles,
  doublers,
  buttons: Buttons,
  session,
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
    // What the last Auto Cycle saw on screen, where newer than the Save (#264).
    const seen = seenByRun(station, cycles, receivedAtOf(station));
    return {
      bucksPerHour: shopMetrics(station, seen.bestCombo).bucksPerHour(
        station.upgradeLevels
      ),
      fuelCap: model.fuelCap,
      used: owned - emptySlots(now),
      owned,
      cookTier: seen.cookTierOnBar,
    };
  }, [station, now, cycles]);

  if (station === null || now === null || strip === null) {
    return (
      <div className="rounded-[5px] border border-border bg-panel p-4 text-center font-mono text-[11px] text-text-dim">
        no sushi station data — load your save first via the cloudsave page
      </div>
    );
  }

  const age = saveAgeMs === null ? "age unknown" : fmtAge(saveAgeMs);
  const windOwned = upgradeOwned(
    station.upgradeLevels,
    SUSHI_UPGRADE.heatOfTheEastWind
  );
  const buys = (plan?.picks ?? []).flatMap((p) =>
    p.buys.map((b) => ({ position: b.position, id: b.id }))
  );

  return (
    <div className="flex flex-col gap-3">
      {session && <SessionStrip view={session} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[5px] border border-border bg-panel px-3 py-2">
        <span className="font-mono text-[10.5px] text-text-muted">manual:</span>
        <div className="flex flex-wrap gap-1.5">
          {Buttons && (
            <Buttons
              buys={buys}
              planning={plan === null || planning}
              windOwned={windOwned}
            />
          )}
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

      {session?.live?.liveCycle != null ? (
        <LiveCyclePanel live={session.live.liveCycle} now={session.now} />
      ) : (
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
          title="what Auto would do next"
        >
          {plan === null && (
            <div className="px-3 py-2 font-mono text-[11px] text-text-dim">
              {planning
                ? "planning Auto's next steps…"
                : "could not plan Auto's next steps: see the logs page"}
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
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <SettingsPanel onSettings={onSettings} settings={settings} />
        <UpgradePanel
          age={age}
          cycles={cycles}
          settings={settings}
          station={station}
        />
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
      {session && <SessionPanel view={session} />}
    </div>
  );
};
