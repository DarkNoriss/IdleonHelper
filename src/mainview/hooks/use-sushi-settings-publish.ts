import { useEffect } from "react";
import { rpc } from "@/lib/rpc";
import { SUSHI_DEFAULTS, useUiPrefsStore } from "@/store/ui-prefs";
import type { SushiSettings } from "@/types/scripts";

/** Tells the main process what the player set on the Sushi Station's page, at
 *  the start and at each change: the Upgrade alert keeps their reserve, and its
 *  Run takes their settings (ADR 0120). */
export const useSushiSettingsPublish = (): void => {
  const stored = useUiPrefsStore((s) => s.sushiAuto);
  const text = JSON.stringify({ ...SUSHI_DEFAULTS, ...stored });
  useEffect(() => {
    void rpc.request.sushiSettingsPublish({
      settings: JSON.parse(text) as SushiSettings,
    });
  }, [text]);
};
