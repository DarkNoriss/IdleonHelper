import { BrowserView } from "electrobun/bun";
import { errorMessage } from "../shared/error-message";
import type { AppRPC } from "../shared/rpc-schema";
import { cancelSignIn, signIn } from "./auth/auth-rpc";
import { isDevBuild } from "./build-info";
import { getMainWindow } from "./main-window";
import {
  freezeBoard,
  gameRestart,
  queueBlock,
  queueEngine,
} from "./queue/index";
import { saveHolder } from "./save/save-holder";
import { cancelSolver, solve, weeklyBattleFetch } from "./scripts/index";
import { researchCycles } from "./scripts/world7/research/app-cycles";
import { pastCycles } from "./scripts/world7/research/past-cycles";
import { sushiSessions } from "./scripts/world7/sushi-station/app-sessions";
import { getState, setState } from "./state-hub";
import { getLogs, logger } from "./utils/index";

// The Bun side of AppRPC: every request and message the view can send.
// Handlers must only throw Error: a non-Error throw sends no response, and the
// caller hangs until its timeout.
export const createAppRpc = () =>
  BrowserView.defineRPC<AppRPC>({
    // Governs Bun-to-view requests only (none today); the view sets its own.
    maxRequestTime: 10_000,
    handlers: {
      requests: {
        stateGet: ({ key }) => getState(key),
        queueEnqueue: ({ id, args }) => {
          logger.log(`RPC: queueEnqueue ${id}`);
          return queueEngine.enqueue(id, args);
        },
        queueRemove: ({ itemId }) => {
          logger.log(`RPC: queueRemove ${itemId}`);
          queueEngine.remove(itemId);
        },
        queueUpdateArgs: ({ itemId, args }) => {
          logger.log(`RPC: queueUpdateArgs ${itemId}`);
          return queueEngine.updateArgs(itemId, args);
        },
        queueClear: () => {
          logger.log("RPC: queueClear");
          queueEngine.clear();
        },
        freezeNoticeClose: ({ id }) => freezeBoard.closeNotice(id),
        freezeLookNow: () => {
          logger.log("RPC: freezeLookNow");
          queueBlock.lookNow();
        },
        freezeTryNow: () => {
          logger.log("RPC: freezeTryNow");
          gameRestart.tryNow();
        },
        freezeGoOn: () => {
          logger.log("RPC: freezeGoOn");
          queueBlock.goOnWithAnyone();
        },
        freezeRestartSwitch: ({ on }) => gameRestart.setSwitch(on),
        constructionSolve: async ({ inventory, weights, solveTime }) => {
          logger.log(
            `RPC: constructionSolve (solveTime: ${solveTime ?? 1000})`
          );
          return await solve(inventory, weights, solveTime ?? 1000);
        },
        constructionSolveCancel: () => {
          logger.log("RPC: constructionSolveCancel");
          cancelSolver();
        },
        weeklyBattleFetch: async () => {
          logger.log("RPC: weeklyBattleFetch");
          return await weeklyBattleFetch();
        },
        logsGet: () => getLogs(),
        scriptConfigsPublish: ({ scriptId, args }) => {
          const current = getState("scriptConfigs");
          setState("scriptConfigs", { ...current, [scriptId]: args });
        },
        appIsDev: () => isDevBuild(),
        authSignIn: () => signIn(),
        authCancel: () => cancelSignIn(),
        sushiSessionsList: () => sushiSessions().list(),
        sushiSessionRead: ({ sessionId }) => sushiSessions().read(sessionId),
        researchCyclesList: () => pastCycles(researchCycles()),
      },
      messages: {
        windowMinimize: () => {
          getMainWindow()?.minimize();
        },
        windowToggleMaximize: () => {
          const window = getMainWindow();
          if (!window) {
            return;
          }
          if (window.isMaximized()) {
            window.unmaximize();
          } else {
            window.maximize();
          }
        },
        windowClose: () => {
          getMainWindow()?.close();
        },
        saveChanged: ({ json, fromCache }) => {
          try {
            saveHolder.put(json, { fromCache });
          } catch (error) {
            logger.warn(`save: kept the last Save - ${errorMessage(error)}`);
          }
        },
      },
    },
  });

export type AppBunRpc = ReturnType<typeof createAppRpc>;
