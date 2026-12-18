import { Electroview } from "electrobun/view";
import type { AppRPC } from "@/shared/rpc-schema";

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
