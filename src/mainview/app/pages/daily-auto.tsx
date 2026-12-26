// Ties the Daily Auto's block to the main process (#675).
import { useMainState } from "@/hooks/use-main-state";
import { useMinute } from "@/hooks/use-now";
import { rpc } from "@/lib/rpc";
import { type DailyAutoAsks, DailyAutoBlockView } from "./daily-auto-block";

const quiet = (asked: Promise<unknown>): void => {
  asked.catch(() => {
    // The state subscription shows what the main process has.
  });
};

export const DailyAuto = ({ open }: Pick<DailyAutoAsks, "open">) => (
  <DailyAutoBlockView
    isPaused={useMainState("queue")?.engineState === "paused"}
    now={useMinute()}
    onGap={(minutes) => quiet(rpc.request.dailyGapSet({ minutes }))}
    onOn={(on) => quiet(rpc.request.dailyAutoSwitch({ on }))}
    onRunNow={() => quiet(rpc.request.dailyRunNow())}
    onSwitch={(entryId, on) =>
      quiet(rpc.request.dailyEntrySwitch({ entryId, on }))
    }
    open={open}
    state={useMainState("dailyAuto")}
  />
);
