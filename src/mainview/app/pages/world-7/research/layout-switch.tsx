import { cn } from "@/lib/utils";

/** Which layout a board shows: the Save's, what a plan changes, or the plan's. */
export type LayoutView = "today" | "changes" | "after";

const VIEWS: readonly LayoutView[] = ["today", "changes", "after"];

/** Picks a board's layout. Without a plan there is only today's. */
export const LayoutSwitch = ({
  view,
  planned,
  onView,
}: {
  view: LayoutView;
  planned: boolean;
  onView: (view: LayoutView) => void;
}) => {
  const shown = planned ? view : "today";
  return (
    <fieldset
      aria-label="Layout shown"
      className="flex items-center gap-1 font-mono text-[11px]"
    >
      {VIEWS.map((one) => (
        <button
          aria-pressed={shown === one}
          className={cn(
            "rounded-[3px] border border-border-soft px-2 py-0.5 text-text-dim disabled:cursor-not-allowed disabled:opacity-40",
            shown === one
              ? "border-primary-dim text-primary"
              : "enabled:hover:text-foreground"
          )}
          data-view={one}
          disabled={!planned && one !== "today"}
          key={one}
          onClick={() => onView(one)}
          type="button"
        >
          {one}
        </button>
      ))}
    </fieldset>
  );
};
