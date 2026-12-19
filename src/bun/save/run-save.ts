import type { CancellationToken } from "../utils/cancellation-token";
import type { SaveSnapshot, SaveSource } from "./save-holder";

/**
 * The Save as a Run reads it (`ctx.save`): the latest Save or null, and a
 * wait for a newer one bound to the Run's token, like the Run's Game.
 */
export type RunSave = {
  latest: () => SaveSnapshot | null;
  /**
   * The first Save received after `after` (epoch ms), or null after
   * `timeoutMs`. Throws the cancellation when the Run is cancelled.
   */
  waitForNewer: (
    after: number,
    options: { timeoutMs: number }
  ) => Promise<SaveSnapshot | null>;
};

/** A source that never has a Save (adapters without one): waits end at once. */
export const noSave: SaveSource = {
  latest: () => null,
  waitForNewer: async (_after, { token }) => {
    token.throwIfCancelled();
    return null;
  },
};

/** Binds a Save source to a Run's token. */
export const bindSave = (
  source: SaveSource,
  token: CancellationToken
): RunSave => ({
  latest: () => source.latest(),
  waitForNewer: (after, { timeoutMs }) =>
    source.waitForNewer(after, { timeoutMs, token }),
});
