import { useEffect } from "react";
import { useMainState } from "@/hooks/use-main-state";
import { autoItemsToUpdate } from "@/lib/auto-item";
import { rpc } from "@/lib/rpc";
import type { ScriptMap } from "@/types/scripts";

/**
 * A settings change gives the Script's Auto Queue item new args: its next
 * Run takes them. `settings` must keep its identity while unchanged.
 */
export const useAutoSettingsSync = (
  scriptId: keyof ScriptMap,
  settings: object
) => {
  const queue = useMainState("queue");
  const items = queue === null ? [] : queue.queue;
  const stale = autoItemsToUpdate(scriptId, items, settings).join(" ");
  useEffect(() => {
    for (const itemId of stale === "" ? [] : stale.split(" ")) {
      void rpc.request.queueUpdateArgs({ itemId, args: ["auto", settings] });
    }
  }, [stale, settings]);
};
