import { useEffect, useState } from "react";
import { onMessage, rpc } from "@/lib/rpc";
import type { MineheadCycleLine } from "@/shared/minehead/cycle-summary";
import { joinCycles } from "./auto-view";

/** The last Minehead Cycles, kept current as they end. */
export const useMineheadCycles = (): readonly MineheadCycleLine[] => {
  const [cycles, setCycles] = useState<readonly MineheadCycleLine[]>([]);
  useEffect(() => {
    let live = true;
    rpc.request.mineheadCyclesList().then(
      (kept) => {
        if (live) {
          setCycles((now) => joinCycles(now, kept));
        }
      },
      (error: unknown) => {
        console.error("Failed to read the past Minehead Cycles:", error);
      }
    );
    const off = onMessage("mineheadCycleAdded", (added) =>
      setCycles((now) => joinCycles(now, [added]))
    );
    return () => {
      live = false;
      off();
    };
  }, []);
  return cycles;
};
