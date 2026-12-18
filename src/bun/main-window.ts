import type { BrowserWindow } from "electrobun/bun";
import type { AppBunRpc } from "./rpc";

// The one main window and the RPC bound to its view. Electrobun handlers get
// no sender, so the window controls and the view pushes go through here.
let mainWindow: BrowserWindow | null = null;
let viewRpc: AppBunRpc | null = null;

export const getMainWindow = (): BrowserWindow | null => mainWindow;

/** The RPC of the main window's view, for pushing messages to it. */
export const getViewRpc = (): AppBunRpc | null => viewRpc;

export const setMainWindow = (
  window: BrowserWindow | null,
  rpc: AppBunRpc | null
): void => {
  mainWindow = window;
  viewRpc = rpc;
};
