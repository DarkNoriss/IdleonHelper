// The Save holder (ADR 0007): the latest Save the view sent, kept in the main
// process for Scripts (`ctx.save`) and the dev command server (`GET /save`).
// It is not the state hub, which echoes every change back to the view.

import type { RawJson } from "../../types/raw-json";
import {
  type CancellationToken,
  OperationCancelledError,
} from "../utils/cancellation-token";

/** One Save with its freshness. */
export type SaveSnapshot = {
  save: RawJson;
  /**
   * The envelope's `lastUpdated`: when the view built it, not the game's
   * write time (#224). Null when the envelope has none.
   */
  lastUpdated: number | null;
  /** When the main process got this Save (epoch ms). */
  receivedAt: number;
  /** Whether Firestore served it from its cache rather than the server. */
  fromCache: boolean;
};

export type SaveWaitOptions = {
  timeoutMs: number;
  token: CancellationToken;
};

/** What a reader of the Save sees: the holder, a Recording or a replay. */
export type SaveSource = {
  /** The latest Save, or null when the view has sent none. */
  latest: () => SaveSnapshot | null;
  /**
   * The first Save received after `after` (epoch ms, compared with
   * `receivedAt`): at once if the latest already is, else when one arrives.
   * Null after `timeoutMs`; throws the cancellation when the token is
   * cancelled.
   */
  waitForNewer: (
    after: number,
    options: SaveWaitOptions
  ) => Promise<SaveSnapshot | null>;
};

export type SaveHolder = SaveSource & {
  /** The latest Save as the view sent it, for a worker; null without one. */
  text: () => string | null;
  /**
   * Keeps the view's Save (the raw-json store's string), or empties the
   * holder on null. A string that is not a JSON object throws and the last
   * Save stays. The same string again only updates `fromCache`.
   */
  put: (json: string | null, meta: { fromCache: boolean }) => void;
  /** Tells of every new Save, from now on. A listener must not throw. */
  onSave: (listener: (save: SaveSnapshot) => void) => void;
  /** Tells of every Save that is not from the cache, also when one that came as
   *  cached turns out to be the server's: the view says so afterwards. */
  onLive: (listener: (save: SaveSnapshot) => void) => void;
  /** Tells when the holder is emptied: the player signed out. */
  onCleared: (listener: () => void) => void;
};

export const createSaveHolder = (
  options: { now?: () => number } = {}
): SaveHolder => {
  const now = options.now ?? Date.now;
  let latest: SaveSnapshot | null = null;
  let latestJson: string | null = null;
  const waiters = new Set<(save: SaveSnapshot) => void>();
  const listeners: ((save: SaveSnapshot) => void)[] = [];
  const liveListeners: ((save: SaveSnapshot) => void)[] = [];
  const clearListeners: (() => void)[] = [];

  const tellLive = (save: SaveSnapshot): void => {
    for (const listener of liveListeners) {
      listener(save);
    }
  };

  const put: SaveHolder["put"] = (json, { fromCache }) => {
    if (json === null) {
      latest = null;
      latestJson = null;
      for (const listener of clearListeners) {
        listener();
      }
      return;
    }
    if (json === latestJson && latest !== null) {
      const turnedLive = latest.fromCache && !fromCache;
      latest = { ...latest, fromCache };
      if (turnedLive) {
        tellLive(latest);
      }
      return;
    }
    const save = JSON.parse(json) as unknown;
    if (save === null || typeof save !== "object" || Array.isArray(save)) {
      throw new Error("the Save is not a JSON object");
    }
    const envelope = save as RawJson;
    latestJson = json;
    latest = {
      save: envelope,
      lastUpdated:
        typeof envelope.lastUpdated === "number" ? envelope.lastUpdated : null,
      receivedAt: now(),
      fromCache,
    };
    const snapshot = latest;
    // A waiter that resolves removes itself; a Set iterates safely past that.
    for (const waiter of waiters) {
      waiter(snapshot);
    }
    for (const listener of listeners) {
      listener(snapshot);
    }
    if (!fromCache) {
      tellLive(snapshot);
    }
  };

  const waitForNewer: SaveSource["waitForNewer"] = (
    after,
    { timeoutMs, token }
  ) =>
    new Promise((resolve, reject) => {
      token.throwIfCancelled();
      if (latest !== null && latest.receivedAt > after) {
        resolve(latest);
        return;
      }
      const finish = (): void => {
        clearTimeout(timer);
        waiters.delete(onSave);
        stopListening();
      };
      const onSave = (save: SaveSnapshot): void => {
        if (save.receivedAt > after) {
          finish();
          resolve(save);
        }
      };
      const timer = setTimeout(() => {
        finish();
        resolve(null);
      }, timeoutMs);
      const stopListening = token.onCancel(() => {
        finish();
        reject(new OperationCancelledError());
      });
      waiters.add(onSave);
    });

  return {
    put,
    latest: () => latest,
    text: () => latestJson,
    waitForNewer,
    onSave: (listener) => void listeners.push(listener),
    onLive: (listener) => void liveListeners.push(listener),
    onCleared: (listener) => void clearListeners.push(listener),
  };
};

/** The app's one holder, fed by the view's `saveChanged` message. */
export const saveHolder = createSaveHolder();
