// The view's half of the Save holder (ADR 0007): each new Save goes to the
// main process as the raw-json store's string. The Firestore listener fires on
// metadata changes too, so the same Save is not sent twice.

import type { SaveChanged } from "@/shared/rpc-schema";
import { isSaveKept, useConnectionStore } from "@/store/connection";
import { useRawJsonStore } from "@/store/raw-json";

/** One `saveChanged` message: the Save's JSON, or null when it was cleared. */
export type SavePushed = SaveChanged;

/**
 * Returns the function to call with the store's string (`""` = no Save) and
 * whether Firestore served it from cache. It sends only when the string
 * changed (content or `lastUpdated`) or `fromCache` did; an empty store sends
 * null once, and nothing before the first Save.
 */
export const createSavePush = (send: (save: SavePushed) => void) => {
  let last: SavePushed = { json: null, fromCache: false };
  return (rawJson: string, fromCache: boolean): void => {
    const json = rawJson === "" ? null : rawJson;
    if (
      json === null
        ? last.json === null
        : json === last.json && fromCache === last.fromCache
    ) {
      return;
    }
    last = { json, fromCache };
    send(last);
  };
};

/** Sends the stores' Save now and at each change, but not while the server's is
 *  taking the place of a kept one (#805); returns what ends it. */
export const startSavePush = (
  send: (save: SavePushed) => void
): (() => void) => {
  const push = createSavePush(send);
  const update = (): void => {
    const connection = useConnectionStore.getState();
    if (connection.isSwappingSave) {
      return;
    }
    push(useRawJsonStore.getState().rawJson, isSaveKept(connection));
  };
  update();
  const unsubscribeSave = useRawJsonStore.subscribe(update);
  const unsubscribeConnection = useConnectionStore.subscribe(update);
  return () => {
    unsubscribeSave();
    unsubscribeConnection();
  };
};
