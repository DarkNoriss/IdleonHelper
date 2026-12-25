// The Due list on the dashboard (#674, ADR 0092): what is due in the game now,
// what is not and why, and when it comes due next. The main process works it
// out; this only shows it, and it starts nothing.
import { Block } from "@/components/terminal/block";
import { useMinute } from "@/hooks/use-now";
import { fmtAge } from "@/lib/format-age";
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import type { DueEntry, DueListState, DueState } from "@/shared/due-list";
import type { NavigationPage } from "../page-ids";

const TONES: Record<DueState, string> = {
  due: "text-primary",
  "not due": "text-text-muted",
  "not known": "text-warn",
};

const nextText = ({ state, next }: DueEntry, now: number): string | null => {
  if (state === "due" || next === null) {
    return null;
  }
  if (next === "unknown") {
    return "next: not known, the Save is too old to tell";
  }
  const left = next.at - now;
  return left <= 0
    ? `next: about now, ${next.what}`
    : `next: in ${next.atMost ? "at most" : "about"} ${hoursAndMinutes(left / 1000)}, ${next.what}`;
};

export const EntryRow = ({
  entry,
  now,
  open,
}: {
  entry: DueEntry;
  now: number;
  open: (page: NavigationPage) => void;
}) => {
  const next = nextText(entry, now);
  return (
    <li>
      <button
        className="grid w-full cursor-pointer grid-cols-[110px_64px_1fr] gap-2 rounded-[4px] px-1.5 py-1 text-left font-mono text-[10.5px] leading-[1.5] transition-colors hover:bg-surface-hi"
        data-due-entry={entry.id}
        // The table gives it a page id, which its test holds.
        onClick={() => open(entry.page as NavigationPage)}
        type="button"
      >
        <span className="text-foreground">{entry.name}</span>
        <span className={TONES[entry.state]} data-due={entry.state}>
          {entry.state}
        </span>
        <span className="text-text-dim">
          {entry.why.map((line) => (
            <span className="block" key={line}>
              {line}
            </span>
          ))}
          {next !== null && <span className="block">{next}</span>}
          <span className="block text-text-muted">
            may spend: {entry.spends}
          </span>
        </span>
      </button>
    </li>
  );
};

const PENDING: Record<Exclude<DueListState["kind"], "ready">, string> = {
  noSave: "What is due is worked out from your Save, and there is none yet.",
  reading: "Looking at the Save…",
  failed:
    "What is due could not be worked out. It is tried again at the next Save.",
};

const GROUPS: readonly [DueEntry["kind"], string][] = [
  ["short", "whenever due"],
  ["step", "once a Game day, in this order"],
];

/** The block for a state; `now` is by our clock. */
export const DueBlockView = ({
  state,
  now,
  open,
}: {
  /** null until the main process has told. */
  state: DueListState | null;
  now: number;
  open: (page: NavigationPage) => void;
}) => {
  if (state === null || state.kind !== "ready") {
    return (
      <Block title="due">
        <div
          className="font-mono text-[10.5px] text-text-dim"
          data-due-pending={state?.kind ?? "reading"}
        >
          {PENDING[state?.kind ?? "reading"]}
        </div>
      </Block>
    );
  }
  const { entries, receivedAt, isKeptSave, isUpdating } = state;
  return (
    <Block title="due">
      <div className="mb-1 font-mono text-[10px] text-text-muted">
        {`by the Save of ${fmtAge(Math.max(0, now - receivedAt))}`}
        {isKeptSave && ", kept from before; a new one is on its way"}
        {isUpdating && <span data-due-updating="">, updating…</span>}
      </div>
      {GROUPS.map(([kind, title]) => (
        <section key={kind}>
          <h3 className="mt-1 font-mono text-[10px] text-text-muted">
            {title}
          </h3>
          <ul>
            {entries
              .filter((entry) => entry.kind === kind)
              .map((entry) => (
                <EntryRow entry={entry} key={entry.id} now={now} open={open} />
              ))}
          </ul>
        </section>
      ))}
    </Block>
  );
};

export const DueBlock = (props: {
  state: DueListState | null;
  open: (page: NavigationPage) => void;
}) => <DueBlockView {...props} now={useMinute()} />;
