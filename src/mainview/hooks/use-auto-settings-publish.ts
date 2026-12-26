import { useEffect } from "react";
import { rpc } from "@/lib/rpc";
import { settingsOf as alchemySettingsOf } from "@/shared/alchemy/settings";
import {
  AUTOS_WITH_SETTINGS,
  type AutoWithSettings,
} from "@/shared/auto-settings";
import { settingsOf } from "@/shared/construction/settings";
import { ALL_JOBS as MINEHEAD_JOBS } from "@/shared/minehead/due";
import { ALL_JOBS as RESEARCH_JOBS } from "@/shared/research/due";
import { SUSHI_AUTO_DEFAULTS, useUiPrefsStore } from "@/store/ui-prefs";

type Settings = Record<string, unknown>;

/**
 * Tells the main process what the player set for each Auto, at the start and at
 * each change: the Due list goes by it while the Auto is off (#674), and the
 * Daily Auto starts the Auto with it (#675), as the Auto's page does.
 */
export const useAutoSettingsPublish = (): void => {
  const alchemy = useUiPrefsStore((s) => s.alchemyAuto);
  const construction = useUiPrefsStore((s) => s.constructionAuto);
  const research = useUiPrefsStore((s) => s.researchAuto);
  const minehead = useUiPrefsStore((s) => s.mineheadAuto);
  const sushi = useUiPrefsStore((s) => s.sushiAuto);
  const settings: Record<AutoWithSettings, object> = {
    "world2.alchemy.alchemy": alchemySettingsOf(alchemy),
    "world3.construction.construction": settingsOf(construction),
    "world7.sushiStation.sushi": { ...SUSHI_AUTO_DEFAULTS, ...sushi },
    "world7.research.research": { ...RESEARCH_JOBS, ...research },
    "world7.minehead.minehead": { ...MINEHEAD_JOBS, ...minehead },
  };
  const text = JSON.stringify(settings);
  // All of them at each change: one that is told again changes nothing.
  useEffect(() => {
    const told = JSON.parse(text) as Record<AutoWithSettings, Settings>;
    for (const scriptId of AUTOS_WITH_SETTINGS) {
      void rpc.request.autoSettingsPublish({
        scriptId,
        settings: told[scriptId],
      });
    }
  }, [text]);
};
