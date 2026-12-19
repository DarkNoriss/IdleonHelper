import { useMemo } from "react";
import { Field, RunBtn, TermInput } from "@/components/terminal";
import { DisabledHint } from "@/components/terminal/disabled-hint";
import { useUpgraderFreshnessGate } from "@/hooks/use-upgrader-freshness-gate";
import { notateNumber } from "@/lib/notateNumber";
import { useGameData } from "@/providers/game-data-provider";
import {
  planShopping,
  shopFromSave,
  shopMetrics,
} from "@/shared/sushi/upgrades";
import { useUiPrefsStore } from "@/store/ui-prefs";
import type { SushiUpgradeBuy } from "@/types/scripts";

const SCRIPT_ID = "world7.sushiStation.sushi";

const StatCell = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline gap-2 border-r border-border-soft px-3 py-1.5 last:border-r-0">
    <span className="text-[9px] tracking-[0.4px] text-text-muted uppercase">
      {label}
    </span>
    <span className="ml-auto font-medium text-foreground">{value}</span>
  </div>
);

/**
 * The upgrade optimizer's shopping list from the Save (#239): Must-haves
 * first, then the best gain per cost, until the bucks above the reserve run
 * out. The `upgrade` button buys it once, each purchase confirmed on screen.
 */
export const UpgradeOptimizer = () => {
  const { sushiStation } = useGameData();
  const reserveHours = useUiPrefsStore(
    (s) => s.sushiOptimizer.reserveHours ?? 0
  );
  const setPrefs = useUiPrefsStore((s) => s.setSushiOptimizer);
  const lastRunAt = useUiPrefsStore((s) => s.sushiUpgraderRun.lastRunAt);
  const setUpgraderRun = useUiPrefsStore((s) => s.setSushiUpgraderRun);

  const { dataIsStale } = useUpgraderFreshnessGate({
    scriptId: SCRIPT_ID,
    lastRunAt,
    setLastRunAt: (ms) => setUpgraderRun({ lastRunAt: ms }),
  });

  const plan = useMemo(() => {
    if (!sushiStation) {
      return null;
    }
    const shop = shopFromSave(sushiStation);
    return {
      shop,
      bucksPerHour: shopMetrics(sushiStation).bucksPerHour(shop.levels),
      ...planShopping(shop, { reserveHours }),
    };
  }, [sushiStation, reserveHours]);

  if (!plan) {
    return (
      <div className="rounded-[5px] border border-border bg-panel p-4 text-center font-mono text-[11px] text-text-dim">
        no sushi station data — load your save first via the cloudsave page
      </div>
    );
  }

  const buys: SushiUpgradeBuy[] = plan.picks.flatMap((p) =>
    p.buys.map((b) => ({ position: b.position, id: b.id }))
  );
  const gate = plan.shop.gate;
  const hint = dataIsStale
    ? "waiting for the Save to show the last run's purchases"
    : buys.length === 0
      ? "nothing to buy now"
      : null;
  const button = (
    <RunBtn
      disabled={hint !== null}
      getArgs={() => ["upgrade", { reserveHours }, buys]}
      label="upgrade"
      scriptId={SCRIPT_ID}
      small
    />
  );

  return (
    <div className="flex flex-col gap-2.5 font-mono text-[11px]">
      <div className="grid grid-cols-3 overflow-hidden rounded-[4px] border border-border bg-panel text-[10.5px]">
        <StatCell label="bucks" value={notateNumber(plan.shop.bucks)} />
        <StatCell label="bucks/hr" value={notateNumber(plan.bucksPerHour)} />
        <StatCell
          label="research"
          value={
            gate.character === undefined
              ? String(gate.level)
              : `${gate.level} (character ${gate.character + 1})`
          }
        />
      </div>
      <div className="flex items-end gap-3 rounded-[5px] border border-border bg-panel p-2.5">
        <Field label="reserve-hours" width="w-[140px]">
          <TermInput
            onChange={(v) => {
              const n = Number(v);
              setPrefs({
                reserveHours: Number.isFinite(n) && n > 0 ? n : 0,
              });
            }}
            value={String(reserveHours)}
          />
        </Field>
        <span className="flex-1 text-text-dim">{plan.end.reason}</span>
        {hint ? (
          <DisabledHint disabled popover={hint}>
            {button}
          </DisabledHint>
        ) : (
          button
        )}
      </div>
      <ol className="rounded-[5px] border border-border bg-panel p-2.5">
        {plan.picks.map((p, i) => (
          <li
            className="flex gap-3 py-0.5"
            key={`${i}-${p.position}-${p.level}`}
          >
            <span className="w-6 text-text-muted">{i + 1}</span>
            <span className="flex-1">
              {p.name} Lv {p.level}
              {p.mustHave ? " (must-have)" : ""}
              {p.buys.length > 1 ? ` + ${p.buys.length - 1} row(s) above` : ""}
            </span>
            <span className="text-amber">{notateNumber(p.cost)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};
