import Electrobun, { BrowserWindow, BuildConfig, Utils } from "electrobun/bun";
import { errorMessage } from "../shared/error-message";
import { viewDevPort, viewDevUrl } from "../shared/view-dev-port";
import { appAlerts } from "./alerts/index";
import { stopBackend } from "./backend/index";
import { isDevBuild } from "./build-info";
import { startDevTools, stopDevTools } from "./dev/index";
import { externalUrlToOpen, type NewWindowDetail } from "./external-links";
import { waitForClose } from "./freeze/finish-close";
import { initializeApp, pushBackendStatus } from "./initialization";
import { setMainWindow } from "./main-window";
import {
  bringBackAutos,
  gameRestart,
  startDueList,
  stopKeepingAutos,
} from "./queue/index";
import { createAppRpc } from "./rpc";
import { allScripts } from "./scripts/index";
import { registerAllScripts } from "./scripts/registry";
import { logger, subscribeToEntries } from "./utils/index";

const BUILT_VIEW_URL = "views://mainview/index.html";

/**
 * In the dev channel, Vite's dev server when it answers (HMR), else the built
 * view. The server is looked for on this run's port (#719), so a second dev
 * app never loads the page another checkout serves.
 */
const resolveViewUrl = async (): Promise<string> => {
  const { channel } = await BuildConfig.get();
  if (channel === "dev") {
    const devServerUrl = viewDevUrl(viewDevPort(process.env));
    try {
      await fetch(devServerUrl, { method: "HEAD" });
      logger.log(`Loading the view from the Vite dev server: ${devServerUrl}`);
      return devServerUrl;
    } catch {
      logger.log(
        `No Vite dev server at ${devServerUrl}; loading the built view`
      );
    }
  }
  return BUILT_VIEW_URL;
};

const createWindow = async (): Promise<void> => {
  logger.log("Creating main window");
  const url = await resolveViewUrl();
  const rpc = createAppRpc();

  // Block every navigation except the app's own view (last match wins), so
  // the window never navigates away from itself.
  const navigationRules = [
    "^*",
    "views://*",
    ...(url === BUILT_VIEW_URL ? [] : [`${url}/*`]),
  ];

  const window = new BrowserWindow({
    title: "IdleonHelper",
    url,
    frame: { width: 958, height: 570 },
    // Frameless with resize borders and the DWM shadow; the view draws the
    // title bar.
    titleBarStyle: "hiddenInset",
    hidden: true,
    rpc,
    navigationRules: JSON.stringify(navigationRules),
  });

  setMainWindow(window, rpc);

  // Push each new entry; the logs page fetches the backlog with logsGet.
  subscribeToEntries((entry) => {
    rpc.send.logAppended(entry);
  });

  window.webview.on("dom-ready", () => {
    window.show();
    pushBackendStatus();
  });

  window.on("close", () => {
    setMainWindow(null, null);
  });
};

// WebView2 never opens popups: window.open and target=_blank links arrive
// here, and only http and https go to the default browser.
Electrobun.events.on(
  "new-window-open",
  (event: { data: { detail: NewWindowDetail } }) => {
    const url = externalUrlToOpen(event.data.detail);
    if (url) {
      Utils.openExternal(url);
    } else {
      logger.warn("Blocked opening a non-http(s) link externally");
    }
  }
);

// Closing the last window quits the app (exitOnLastWindowClosed). This runs
// synchronously and is not awaited: native code hard-exits right after, so
// cleanup here must be synchronous and use static imports only.
Electrobun.events.on("before-quit", () => {
  logger.log("App quitting...");
  // First: the Runs that end with the backend are not turned off.
  stopKeepingAutos();
  // Half a close would leave a process of the game without a window (#460).
  waitForClose(gameRestart.closingGame());
  stopBackend();
  if (isDevBuild()) {
    stopDevTools();
  }
});

logger.log("Electrobun app starting");

registerAllScripts(allScripts);
bringBackAutos();
startDueList();
appAlerts.start();

// Dev-only tooling: never started in an installed (canary/stable) build.
if (isDevBuild()) {
  startDevTools(
    allScripts.map((s) => ({ id: s.id, name: s.name, recurring: s.recurring }))
  );
}

createWindow()
  .then(() => {
    // Initialize in the background so window creation is never blocked.
    setTimeout(initializeApp, 0);
  })
  .catch((error) => {
    logger.error(`Failed to create the main window: ${errorMessage(error)}`);
  });
