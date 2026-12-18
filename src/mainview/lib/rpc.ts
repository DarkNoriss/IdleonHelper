import { Electroview } from "electrobun/view";
import type { AppRPC, EnqueueParams } from "@/shared/rpc-schema";
import type { AppState, ScriptMap } from "@/types/scripts";

// The view's side of AppRPC. Call the Bun side directly:
// rpc.request.<name>(params, { maxRequestTime }) and rpc.send.<name>(payload).
export const rpc = Electroview.defineRPC<AppRPC>({
  // Electrobun's 1 s default is too tight for a busy main process. Long calls
  // (the solver, sign-in, the weekly-battle fetch) pass their own bound.
  maxRequestTime: 10_000,
  handlers: { requests: {}, messages: {} },
});

export const electroview = new Electroview({ rpc });

type ViewMessages = AppRPC["webview"]["messages"];

/** Listens for a message pushed by Bun; returns the unsubscribe function. */
export const onMessage = <K extends keyof ViewMessages>(
  name: K,
  callback: (payload: ViewMessages[K]) => void
): (() => void) => {
  rpc.addMessageListener(name, callback);
  return () => {
    rpc.removeMessageListener(name, callback);
  };
};

/** Reads one app-state key, typed by the key. */
export const getMainState = <K extends keyof AppState>(
  key: K
): Promise<AppState[K]> =>
  // The schema types the response as the union of every key's value.
  rpc.request.stateGet({ key }) as Promise<AppState[K]>;

/** Enqueues a script with args typed by its id; resolves to the item id. */
export const enqueueScript = <K extends keyof ScriptMap>(
  id: K,
  args: ScriptMap[K]["args"]
): Promise<{ itemId: string }> =>
  // A generic `K` can't narrow EnqueueParams' correlated union.
  rpc.request.queueEnqueue({ id, args } as EnqueueParams);
