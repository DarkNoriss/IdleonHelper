import { useMainState } from "@/hooks/use-main-state";
import { useNow } from "@/hooks/use-now";
import { rpc } from "@/lib/rpc";
import { standsText } from "@/lib/unfinished-game";
import type { BlockButton } from "@/shared/freeze";
import type { QueueItem, ScriptMap } from "@/types/scripts";
import { elapsed } from "./clock";
import { activityLine, BUTTON_TEXT, SWITCH_TEXT } from "./freeze-text";
import { noticeText } from "./notice-text";
import { PauseButton, pausedLine } from "./pause";
import { QUEUE_NOTE_TEXT } from "./queue-note-text";
import { QueueChip, WaitingItems } from "./waiting-items";

/** While it runs, it plays the game: nothing is blocked then. */
const MINEHEAD: keyof ScriptMap = "world7.minehead.minehead";

export const QueueDock = () => {
  const queue = useMainState("queue");
  const freeze = useMainState("freeze");
  const activity = freeze?.activity ?? null;
  const queueNote = useMainState("queueNote");
  const notices = freeze?.notices ?? [];
  const unfinished = useMainState("minehead")?.unfinished ?? null;
  const running = queue?.runningItem ?? null;
  const queued = (queue?.queue ?? []).filter((i) => i.status === "queued");
  const isPaused = queue?.engineState === "paused";
  const total = (running ? 1 : 0) + queued.length;

  const now = useNow(running !== null || activity?.kind === "restarting");

  const handleStop = () => {
    if (running) {
      rpc.request.queueRemove({ itemId: running.itemId }).catch(() => {
        // IPC failures here would only happen if the backend went away; the
        // queue state subscription will reconcile on the next tick.
      });
    }
  };

  const handleClearAll = () => {
    rpc.request.queueClear().catch(() => {
      // same — queue state subscription reconciles next tick.
    });
  };

  const handlePause = () => {
    rpc.request.queuePause().catch(() => {
      // same — queue state subscription reconciles next tick.
    });
  };

  const handleResume = () => {
    rpc.request.queueResume().catch(() => {
      // same — queue state subscription reconciles next tick.
    });
  };

  const handleRemove = (item: QueueItem) => {
    rpc.request.queueRemove({ itemId: item.itemId }).catch(() => {
      // same — queue state subscription reconciles next tick.
    });
  };

  const handleCloseNotice = (id: string) => {
    rpc.request.freezeNoticeClose({ id }).catch(() => {
      // same — the freeze state subscription reconciles next tick.
    });
  };

  const handleSwitch = (on: boolean) => {
    rpc.request.freezeRestartSwitch({ on }).catch(() => {
      // same — the freeze state subscription reconciles next tick.
    });
  };

  const handleBlockButton = (button: BlockButton) => {
    const ask = {
      "try-now": () => rpc.request.freezeTryNow(),
      "look-now": () => rpc.request.freezeLookNow(),
      "go-on": () => rpc.request.freezeGoOn(),
    }[button];
    ask().catch(() => {
      // same — the freeze state subscription reconciles next tick.
    });
  };

  return (
    <div className="flex min-h-[78px] shrink-0 flex-col border-t border-border bg-panel font-mono">
      <div className="flex h-[22px] items-center justify-between border-b border-border-soft px-2.5 text-[10px]">
        <div className="flex items-center gap-2.5">
          <span className="text-primary">▣</span>
          <span className="font-medium text-foreground">queue</span>
          <span className="text-text-muted">
            {running ? "1" : "0"} running · {queued.length} queued
          </span>
          {queue && (
            <PauseButton
              isPaused={isPaused}
              onPause={handlePause}
              onResume={handleResume}
            />
          )}
          {(total > 0 || queueNote === "backend-gone") && (
            <button
              className="cursor-pointer border-none bg-transparent px-1 font-mono text-[10px] text-text-dim hover:text-foreground"
              onClick={handleClearAll}
              type="button"
            >
              × clear all
            </button>
          )}
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-text-dim hover:text-foreground">
          <input
            checked={freeze?.isRestartOn ?? false}
            className="h-3 w-3 cursor-pointer accent-primary"
            disabled={freeze === null}
            onChange={(e) => handleSwitch(e.target.checked)}
            type="checkbox"
          />
          {SWITCH_TEXT}
        </label>
      </div>

      {isPaused && (
        <div className="border-b border-border-soft px-2.5 py-1 text-[10px] text-amber">
          {pausedLine(running?.scriptName ?? null)}
        </div>
      )}

      {queueNote && (
        <div className="border-b border-border-soft px-2.5 py-1 text-[10px] text-amber">
          {QUEUE_NOTE_TEXT[queueNote]}
        </div>
      )}

      {notices.map((notice) => (
        <div
          className="flex items-center gap-2 border-b border-border-soft px-2.5 py-1 text-[10px] text-amber"
          key={notice.id}
        >
          <span className="min-w-0 flex-1">{noticeText(notice)}</span>
          <button
            aria-label="close notice"
            className="shrink-0 cursor-pointer border-none bg-transparent px-1 font-mono text-[10px] leading-none text-text-muted hover:text-foreground"
            onClick={() => handleCloseNotice(notice.id)}
            type="button"
          >
            ×
          </button>
        </div>
      ))}

      {unfinished && running?.scriptId !== MINEHEAD && (
        <div className="border-b border-border-soft px-2.5 py-1 text-[10px] text-amber">
          {standsText(unfinished)}
        </div>
      )}

      {activity && (
        <div className="flex items-center gap-2 border-b border-border-soft px-2.5 py-1 text-[10px] text-amber">
          <span className="min-w-0 flex-1">{activityLine(activity, now)}</span>
          {activity.kind === "blocked" &&
            activity.buttons.map((button) => (
              <button
                className="shrink-0 cursor-pointer rounded-[3px] border border-primary-dim bg-transparent px-2 py-0.5 font-mono text-[10px] text-amber hover:bg-primary-dim/10 disabled:cursor-default disabled:opacity-60"
                disabled={button !== "try-now" && activity.nextLookAt === null}
                key={button}
                onClick={() => handleBlockButton(button)}
                type="button"
              >
                {BUTTON_TEXT[button]}
              </button>
            ))}
        </div>
      )}

      <div className="flex min-h-[56px] flex-1 items-center gap-2 px-2.5">
        {running ? (
          <>
            <span className="animate-v3pulse inline-block h-2 w-2 shrink-0 rounded-full bg-primary" />
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] text-foreground">
                <span className="text-primary">❯</span>
                <span className="truncate font-medium">
                  {running.scriptName}
                </span>
                <span className="shrink-0 text-[10px] text-text-muted">
                  · {elapsed(now - running.enqueuedAt)}
                </span>
              </div>
              <div className="relative h-0.5 overflow-hidden rounded-[1px] bg-surface">
                <div className="animate-v3indeterminate absolute inset-y-0 left-0 w-1/3 bg-primary" />
              </div>
            </div>
            <button
              className="shrink-0 cursor-pointer rounded-[3px] border border-primary-dim bg-transparent px-2.5 py-1 font-mono text-[10px] text-amber hover:bg-primary-dim/10"
              onClick={handleStop}
              type="button"
            >
              ■ stop
            </button>
            {queued.length > 0 && (
              <>
                <span className="mx-1 h-9 w-px shrink-0 bg-border-soft" />
                <div className="flex shrink-0 gap-1 overflow-hidden">
                  {queued.slice(0, 3).map((q, i) => (
                    <QueueChip
                      item={q}
                      key={q.itemId}
                      onRemove={handleRemove}
                      place={i + 2}
                    />
                  ))}
                  {queued.length > 3 && (
                    <span className="self-center px-1 text-[10px] text-text-muted">
                      +{queued.length - 3}
                    </span>
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <WaitingItems items={queued} onRemove={handleRemove} />
        )}
      </div>
    </div>
  );
};
