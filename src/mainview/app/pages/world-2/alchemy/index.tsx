import { useMemo } from "react";
import { PageHead } from "@/components/terminal";
import { RunBtn } from "@/components/terminal/run-btn";
import { useMainState } from "@/hooks/use-main-state";
import { useGameData } from "@/providers/game-data-provider";
import { planPrismaBubbles } from "@/shared/alchemy/prisma-order";
import { type AlchemySettings, settingsOf } from "@/shared/alchemy/settings";
import { useRawJsonStore } from "@/store/raw-json";
import { hasOldBubblePicks, useUiPrefsStore } from "@/store/ui-prefs";
import type { AlchemyArgs } from "@/types/scripts";
import { AlchemyPage } from "./alchemy-page";
import { AUTO_LABEL } from "./auto-panel";
import { offToday, withUpgradesSeen } from "./seen-in-game";
import { useAutoView } from "./use-auto-view";

/** Runs the job of a row once. */
const OnceBtn = ({
  mode,
  settings,
  prisma,
}: {
  mode: AlchemyArgs[0];
  settings: AlchemySettings;
  /** The Prisma bubbles that the row names: exactly those are made. */
  prisma?: readonly number[];
}) => (
  <RunBtn
    argsMatch={([running]) => running === mode}
    getArgs={() => (prisma ? [mode, settings, prisma] : [mode, settings])}
    isDevDefault={false}
    label="Only this, once"
    scriptId="world2.alchemy.alchemy"
    small
  />
);

const Alchemy = () => {
  const { alchemy: saved, daily } = useGameData();
  const savedAt = useRawJsonStore((s) => s.parsedJson?.lastUpdated ?? null);
  const kept = useUiPrefsStore((s) => s.alchemyAuto);
  const setSettings = useUiPrefsStore((s) => s.setAlchemyAuto);
  const hasPicks = useUiPrefsStore((s) => hasOldBubblePicks(s.alchemy));
  const forgetPicks = useUiPrefsStore((s) => s.forgetOldBubblePicks);
  // The same object until something in it changes, as the plan is asked by it.
  const settings = useMemo(() => settingsOf(kept), [kept]);
  const auto = useAutoView(settings);
  const seen = useMainState("alchemyParticleUpgrades") ?? null;
  const pricesOff = useMainState("alchemyPricesOff") ?? [];
  const alchemy = useMemo(
    () => saved && withUpgradesSeen(saved, savedAt, seen),
    [saved, savedAt, seen]
  );
  const named = useMemo(
    () =>
      (
        (alchemy && planPrismaBubbles(alchemy, settings.prismaOrder)?.make) ??
        []
      ).map(({ flatIndex }) => flatIndex),
    [alchemy, settings]
  );
  return (
    <>
      <PageHead path="world-2 / alchemy" title="alchemy" />
      <AlchemyPage
        alchemy={alchemy}
        auto={auto}
        autoButton={
          <RunBtn
            argsMatch={([mode]) => mode === "auto"}
            getArgs={() => ["auto", settings]}
            isDevDefault={false}
            label={AUTO_LABEL}
            scriptId="world2.alchemy.alchemy"
          />
        }
        buttons={{
          particles: <OnceBtn mode="particles" settings={settings} />,
          normal: <OnceBtn mode="bubbles" settings={settings} />,
          liquids: <OnceBtn mode="liquids" settings={settings} />,
          prisma: <OnceBtn mode="prisma" prisma={named} settings={settings} />,
          vials: <OnceBtn mode="vials" settings={settings} />,
          cauldrons: <OnceBtn mode="cauldrons" settings={settings} />,
          coins: <OnceBtn mode="coins" settings={settings} />,
          posts: <OnceBtn mode="posts" settings={settings} />,
        }}
        onPicksGone={hasPicks ? forgetPicks : undefined}
        onSettings={setSettings}
        pricesOff={offToday(
          pricesOff,
          savedAt,
          daily?.allowances[0]?.lostAt ?? null
        )}
        savedAt={savedAt}
        settings={settings}
      />
    </>
  );
};

export default Alchemy;
