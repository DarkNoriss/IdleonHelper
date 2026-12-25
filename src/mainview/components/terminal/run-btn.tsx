import { useEffect, useState } from "react";
import { useMainState } from "@/hooks/use-main-state";
import { enqueueScript, rpc } from "@/lib/rpc";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/shared/error-message";
import type { ScriptMap } from "@/types/scripts";

type RunBtnProps<T extends keyof ScriptMap = keyof ScriptMap> = {
  scriptId: T;
  label: string;
  getArgs?: () => ScriptMap[T]["args"];
  disabled?: boolean;
  small?: boolean;
  /** Quieter while idle, beside a page's main controls. */
  secondary?: boolean;
  className?: string;
  /**
   * Which Queue items of the Script are this button's, by their args (one
   * Script with modes has one button per mode); unset, every item is.
   */
  argsMatch?: (args: readonly unknown[]) => boolean;
  /**
   * Whether the dev command server runs the Script with this button's args
   * when it is given none. False where a Run spends what cannot be taken back.
   */
  isDevDefault?: boolean;
};

type RunState = "idle" | "running" | "queued";

export const RunBtn = <T extends keyof ScriptMap>({
  scriptId,
  label,
  getArgs,
  disabled,
  small,
  secondary,
  className,
  argsMatch,
  isDevDefault = true,
}: RunBtnProps<T>) => {
  const queue = useMainState("queue");
  const [error, setError] = useState<string | null>(null);

  const mine = (item: { scriptId: string; args: unknown[] }) =>
    item.scriptId === scriptId && (argsMatch?.(item.args) ?? true);
  const runningItem =
    queue?.runningItem && mine(queue.runningItem) ? queue.runningItem : null;
  const queuedItem =
    queue?.queue.find((i) => mine(i) && i.status === "queued") ?? null;

  const state: RunState = runningItem
    ? "running"
    : queuedItem
      ? "queued"
      : "idle";

  // Drop any stale error as soon as the button transitions out of idle — a
  // successful new run has taken off. The click handler also clears upfront
  // so the error never lingers visually after a retry.
  const [prevState, setPrevState] = useState(state);
  if (prevState !== state) {
    setPrevState(state);
    if (state !== "idle") {
      setError(null);
    }
  }

  const rawArgs = getArgs?.() ?? [];
  const argsKey = JSON.stringify(rawArgs);

  useEffect(() => {
    if (isDevDefault) {
      rpc.request.scriptConfigsPublish({
        scriptId,
        args: rawArgs as unknown[],
      });
    }
  }, [scriptId, argsKey, isDevDefault]);

  const handleClick = async () => {
    setError(null);
    try {
      if (runningItem) {
        await rpc.request.queueRemove({ itemId: runningItem.itemId });
        return;
      }
      if (queuedItem) {
        await rpc.request.queueRemove({ itemId: queuedItem.itemId });
        return;
      }
      const args = (getArgs?.() ?? []) as ScriptMap[T]["args"];
      await enqueueScript(scriptId, args);
    } catch (err) {
      setError(errorMessage(err, `Failed to run ${label}`));
    }
  };

  const isDisabled = state === "idle" && disabled;

  const sizing = small
    ? "px-2.5 py-[5px] text-[10.5px]"
    : "px-3.5 py-1.5 text-[11px]";

  const base =
    "inline-flex select-none items-center gap-1.5 rounded-[3px] border font-mono font-semibold leading-none transition-colors disabled:cursor-default";

  const byState = {
    running:
      "border-primary-dim bg-transparent text-amber hover:bg-primary-dim/10",
    queued:
      "border-primary-dim bg-surface-hi text-amber hover:bg-surface-hi/80",
    idle: isDisabled
      ? "border-border bg-surface text-text-muted opacity-60"
      : secondary
        ? "border-border bg-surface text-text-dim hover:bg-surface-hi"
        : "border-transparent bg-primary text-primary-ink hover:bg-primary-hover",
  } as const;

  return (
    // `h-fit w-fit` keep the wrapper at content size in any container so
    // flex/grid `stretch` defaults can't expand it. We deliberately avoid
    // `self-*` so the parent's `items-*` (e.g. `items-end` on a row of
    // buttons) controls vertical alignment.
    <div className="inline-flex h-fit w-fit flex-col gap-1">
      <button
        className={cn(base, sizing, byState[state], className)}
        disabled={isDisabled}
        onClick={handleClick}
        type="button"
      >
        {state === "running" ? (
          <>
            <span className="animate-v3spin inline-block h-2 w-2 rounded-full border-[1.5px] border-amber border-t-transparent" />
            running · click to stop
          </>
        ) : state === "queued" ? (
          "⋯ queued · click to cancel"
        ) : (
          <>
            <span>▶</span>
            <span>{label}</span>
          </>
        )}
      </button>
      {error && (
        <span className="font-mono text-[10px] text-destructive">{error}</span>
      )}
    </div>
  );
};
