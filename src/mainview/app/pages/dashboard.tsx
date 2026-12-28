import { useEffect, useRef, useState } from "react";
import { engineTile } from "@/components/queue-dock/freeze-text";
import { Alert, Block, PageHead, QuickTile, Stat } from "@/components/terminal";
import { useMainState } from "@/hooks/use-main-state.ts";
import { useGameData } from "@/providers/game-data-provider";
import {
  withJewelCogsSeen,
  withParticleUpgradesSeen,
  withParticlesBlocked,
  withTriesSeen,
} from "@/shared/daily-allowance";
import { useIsSignedIn } from "@/store/connection";
import { useNavigationStore } from "@/store/navigation.ts";
import { AlertsBlock } from "./alerts-block";
import { DailyAuto } from "./daily-auto";
import { DailyBlock } from "./daily-block";
import { DueBlock } from "./due-block";
import { MissingBlock } from "./missing-block";
import { UnfinishedBlock } from "./unfinished-block";
import { useParticlesBlocked } from "./world-2/alchemy/use-particles-blocked";

const formatSession = (ms: number): string => {
  const totalMin = Math.floor(ms / 60_000);
  if (totalMin < 60) {
    return `${totalMin}m`;
  }
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${m}m`;
};

const Dashboard = () => {
  const setPage = useNavigationStore((s) => s.setPage);
  const queue = useMainState("queue");
  const minehead = useMainState("minehead");
  const dueList = useMainState("dueList");
  const alerts = useMainState("dashboardAlerts");
  const activity = useMainState("freeze")?.activity ?? null;
  const running = queue?.runningItem ?? null;
  const engineState = queue?.engineState ?? "idle";
  const queuedCount = (queue?.queue ?? []).filter(
    (i) => i.status === "queued"
  ).length;

  const [lastRun, setLastRun] = useState<string | null>(null);
  const prevRunningName = useRef<string | null>(null);
  useEffect(() => {
    if (running) {
      prevRunningName.current = running.scriptName;
    } else if (prevRunningName.current) {
      setLastRun(prevRunningName.current);
      prevRunningName.current = null;
    }
  }, [running]);

  const [startedAt] = useState(() => Date.now());
  const [session, setSession] = useState("0m");
  useEffect(() => {
    // Display is minute-granular, so polling every 30s is more than enough.
    const t = setInterval(() => {
      setSession(formatSession(Date.now() - startedAt));
    }, 30_000);
    return () => clearInterval(t);
  }, [startedAt]);

  const isSignedIn = useIsSignedIn();
  const { daily, missingSalts, alchemy } = useGameData();
  const jewelCogsSeen = useMainState("constructionJewelCogs");
  const upgradesSeen = useMainState("alchemyParticleUpgrades") ?? null;
  const particlesBlocked = useParticlesBlocked(
    alchemy,
    daily?.savedAt ?? null,
    upgradesSeen
  );

  const goto = (page: Parameters<typeof setPage>[0]) => () => setPage(page);

  return (
    <>
      <PageHead path="dashboard" title="dashboard" />
      {!isSignedIn && (
        <Alert tone="warn">
          not signed in — game data won't sync from firebase. open the profile
          menu in the title bar to sign in with google. scripts that need synced
          data will be locked until then.
        </Alert>
      )}
      <div className="mb-2.5 grid grid-cols-4 gap-2">
        <Stat
          label="engine"
          tone={
            activity || engineState === "paused"
              ? "var(--amber)"
              : engineState === "running"
                ? "var(--primary)"
                : "var(--text-dim)"
          }
          value={engineTile(activity, engineState)}
        />
        <Stat
          label="queue"
          value={running ? `1+${queuedCount}` : String(queuedCount)}
        />
        <Stat label="session" value={session} />
        <Stat label="last-run" value={lastRun ?? "—"} />
      </div>
      <UnfinishedBlock game={minehead?.unfinished ?? null} open={setPage} />
      <AlertsBlock open={setPage} state={alerts} />
      <DailyBlock
        daily={
          daily &&
          withTriesSeen(
            withJewelCogsSeen(
              withParticlesBlocked(
                withParticleUpgradesSeen(daily, upgradesSeen),
                particlesBlocked
              ),
              jewelCogsSeen
            ),
            minehead?.triesSeen ?? null
          )
        }
        open={setPage}
      />
      <DueBlock open={setPage} state={dueList} />
      <DailyAuto open={setPage} />
      <MissingBlock open={setPage} salts={missingSalts} />
      <Block tag="scripts" title="quick-launch">
        <div className="grid grid-cols-3 gap-1.5">
          <QuickTile
            desc="burn time candy"
            label="candy"
            onClick={goto("general/candy")}
          />
          <QuickTile
            desc="rotate daily stores"
            label="store-items"
            onClick={goto("general/store-items")}
          />
          <QuickTile
            desc="place + collect"
            label="trapping"
            onClick={goto("world3/trapping")}
          />
          <QuickTile
            desc="optimize board"
            label="construction"
            onClick={goto("world3/construction")}
          />
          <QuickTile
            desc="merge sushi"
            label="sushi-station"
            onClick={goto("world7/sushi-station")}
          />
          <QuickTile
            desc="beat the Opponents"
            label="minehead"
            onClick={goto("world7/minehead")}
          />
          <QuickTile
            desc="autobattler"
            label="summoning"
            onClick={goto("world6/summoning")}
          />
        </div>
      </Block>
    </>
  );
};

export default Dashboard;
