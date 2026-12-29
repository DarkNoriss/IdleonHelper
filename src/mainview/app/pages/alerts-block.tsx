// The Dashboard alerts (#781, ADR 0113): what needs the player now, and which
// Script clears it. The main process works them out; this only shows them, and
// it starts nothing.
import { Block } from "@/components/terminal/block";
import { useMinute } from "@/hooks/use-now";
import { fmtAge } from "@/lib/format-age";
import type { DashboardAlertsState } from "@/shared/dashboard-alerts";
import type { NavigationPage } from "../page-ids";

const PENDING: Record<
  Exclude<DashboardAlertsState["kind"], "ready">,
  string
> = {
  noSave: "Alerts are worked out from your Save, and there is none yet.",
  checking: "Checking…",
  failed:
    "The alerts could not be worked out. It is tried again at the next Save.",
};

type AlertsProps = {
  /** null until the main process has told. */
  state: DashboardAlertsState | null;
  open: (page: NavigationPage) => void;
};

/** The block for a state; `now` is by our clock. */
export const AlertsBlockView = ({
  state,
  now,
  open,
}: AlertsProps & { now: number }) => {
  if (state === null || state.kind !== "ready") {
    const kind = state?.kind ?? "checking";
    return (
      <Block title="alerts">
        <div
          className="font-mono text-[10.5px] text-text-dim"
          data-alerts-pending={kind}
        >
          {PENDING[kind]}
        </div>
      </Block>
    );
  }
  const { alerts, notes, receivedAt, isKeptSave, isUpdating, notWorkedOut } =
    state;
  return (
    <Block title="alerts">
      <div className="mb-1 font-mono text-[10px] text-text-muted">
        {`by the Save of ${fmtAge(Math.max(0, now - receivedAt))}`}
        {isKeptSave &&
          ", kept from before: how many Observation rolls are left today is not known until a new one comes"}
        {isUpdating && <span data-alerts-updating="">, updating…</span>}
      </div>
      {alerts.length === 0 ? (
        <div className="font-mono text-[10.5px] text-text-dim">
          {isKeptSave || notWorkedOut.length > 0
            ? "nothing that this Save can tell"
            : "nothing needs you now"}
        </div>
      ) : (
        <ul>
          {alerts.map(({ id, title, text, page }) => (
            <li key={id}>
              <button
                className="w-full cursor-pointer rounded-[4px] px-1.5 py-1 text-left font-mono text-[10.5px] leading-[1.5] transition-colors hover:bg-surface-hi"
                data-alert={id}
                onClick={() => open(page)}
                type="button"
              >
                <span className="block text-primary">{title}</span>
                <span className="block text-text-dim">{text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {notWorkedOut.map((name) => (
        <div
          className="font-mono text-[10.5px] text-text-dim"
          data-alerts-missing=""
          key={name}
        >
          {`The alerts of ${name} could not be worked out. It is tried again at the next Save.`}
        </div>
      ))}
      {notes.map(({ id, text, page }) => (
        <button
          className="w-full cursor-pointer rounded-[4px] px-1.5 py-1 text-left font-mono text-[10.5px] leading-[1.5] text-text-dim transition-colors hover:bg-surface-hi"
          data-alert-note={id}
          key={id}
          onClick={() => open(page)}
          type="button"
        >
          {text}
        </button>
      ))}
    </Block>
  );
};

export const AlertsBlock = (props: AlertsProps) => (
  <AlertsBlockView {...props} now={useMinute()} />
);
