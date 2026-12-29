import { ref as dbRef, get, off, onValue } from "firebase/database";
import {
  type DocumentSnapshot,
  doc,
  getDoc,
  onSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { useConnectionStore } from "@/store/connection";
import { useRawJsonStore } from "@/store/raw-json";
import { database, firestore } from "./client";

const MAX_CONSECUTIVE_ERRORS = 3;

// Per signed-in user we read TWO storage backends -- mirroring how IdleOn /
// IdleonToolbox split persistence:
//   - `_data/{uid}` lives in **Firestore**. This is the main game state with
//     flat top-level keys (`Sushi`, `OptLacc`, `Atoms`, ...). Mirrored into
//     the envelope under `data`.
//   - `_comp/{uid}` lives in **Realtime Database** (NOT Firestore). Companion
//     / pet state -- `{ d, e, l[], o, p, s, t, x, y }`. Mirrored under
//     `companion`.
//
// Both subscriptions update private module-scoped caches; whenever EITHER
// fires, we rebuild the full envelope JSON and push it to the raw-json store.
// This keeps the persisted shape consistent regardless of which source updated.
//
// Error handling: companion failures are non-essential -- they don't escalate
// the connection state to "error" because most parsers run fine without it.
// Only `_data/{uid}` failures bump the error counter.

type CloudsaveDoc = Record<string, unknown> & { lastUpdated?: number };
type CompanionDoc = Record<string, unknown>;

let latestDataDoc: CloudsaveDoc | null = null;
let latestCompanionDoc: CompanionDoc | null = null;
/** Goes up with all that Firebase tells and at each (un)subscribe: a read from
 *  before that is overtaken (#808). */
let toldCount = 0;

const rebuildEnvelope = (): void => {
  if (!latestDataDoc) {
    return;
  }
  const lastUpdated =
    typeof latestDataDoc.lastUpdated === "number"
      ? latestDataDoc.lastUpdated
      : Date.now();
  const envelope = {
    data: latestDataDoc,
    charNames: null,
    companion: latestCompanionDoc,
    guildData: null,
    tournament: null,
    serverVars: null,
    accountCreateTime: null,
    lastUpdated,
    extraData: null,
  };
  const json = JSON.stringify(envelope);
  try {
    useRawJsonStore.getState().setRawJson(json);
  } finally {
    // A full disk throws with the Save stored. Without its time every Save of
    // the session would count as kept (#808).
    useConnectionStore.getState().setLastUpdated(lastUpdated);
  }
};

/**
 * Stores the server's Save in the place of a kept one, so that Bun is told of
 * it and of its cleared mark at once (#805). The mark first would call the old
 * Save the server's. The Save first would send it as kept, and nobody who
 * waits for a new Save takes it after that.
 */
const replaceKeptSave = (store: () => void): void => {
  const kept = useRawJsonStore.getState();
  try {
    useConnectionStore.getState().beginSaveSwap();
    store();
  } finally {
    // It can throw before the Save is stored, and after (a full disk).
    const isStillKept = useRawJsonStore.getState() === kept;
    useConnectionStore.getState().setStale(isStillKept);
  }
};

/** Stores what Firebase has of the game data, with its mark. */
const takeSnapshot = (snap: DocumentSnapshot): void => {
  toldCount++;
  const conn = useConnectionStore.getState();
  const { fromCache } = snap.metadata;

  if (!snap.exists()) {
    latestDataDoc = null;
    // First, so that the Save of before never counts as the server's.
    conn.setLastUpdated(null);
    conn.setStale(fromCache);
    return;
  }
  const storeSave = (): void => {
    latestDataDoc = snap.data() as CloudsaveDoc;
    rebuildEnvelope();
  };
  // Not with nothing of Firebase before it, as at an app start: that Save
  // is told as kept and then as live, since it can be from before the start.
  // One from Firestore's cache comes before it only with a persistent
  // cache, which client.ts does not turn on (Firestore's documentation;
  // not tried here).
  if (conn.isStale && !fromCache && conn.lastUpdated !== null) {
    replaceKeptSave(storeSave);
    return;
  }
  conn.setStale(fromCache);
  storeSave();
};

export const subscribeToCloudsave = (uid: string): Unsubscribe => {
  // Reset caches on each (re)subscribe -- switching accounts shouldn't leak
  // companion state from the previous user into the new envelope.
  latestDataDoc = null;
  latestCompanionDoc = null;
  toldCount++;

  const dataRef = doc(firestore, "_data", uid);
  const compRef = dbRef(database, `_comp/${uid}`);

  const unsubData = onSnapshot(
    dataRef,
    { includeMetadataChanges: true },
    (snap) => {
      useConnectionStore.getState().resetErrors();
      takeSnapshot(snap);
    },
    (err) => {
      const conn = useConnectionStore.getState();
      conn.bumpError();
      const consecutive = useConnectionStore.getState().consecutiveErrors;
      if (consecutive >= MAX_CONSECUTIVE_ERRORS) {
        conn.setStatus("error");
        conn.setError(`cloudsave subscription failed: ${err.message}`);
      } else {
        conn.setStatus("reconnecting");
      }
    }
  );

  const compListener = onValue(
    compRef,
    (snap) => {
      toldCount++;
      latestCompanionDoc = snap.exists() ? (snap.val() as CompanionDoc) : null;
      rebuildEnvelope();
    },
    () => {
      // Companion doc is non-essential; reset cache and keep going.
      latestCompanionDoc = null;
      rebuildEnvelope();
    }
  );

  return () => {
    unsubData();
    off(compRef, "value", compListener);
    latestDataDoc = null;
    latestCompanionDoc = null;
    toldCount++;
  };
};

// One-shot fetch of the current cloudsave + companion data. Used to repopulate
// after the user manually clears local state -- listeners won't re-fire unless
// the underlying doc changes, so we explicitly read once. What the listeners
// tell meanwhile wins over this read, and so does a sign-out (#808).
export const refreshCloudsave = async (uid: string): Promise<void> => {
  const dataRef = doc(firestore, "_data", uid);
  const compRef = dbRef(database, `_comp/${uid}`);

  const toldBefore = toldCount;
  const [dataSnap, compSnap] = await Promise.all([
    getDoc(dataRef),
    get(compRef).catch(() => null),
  ]);

  // The listener has had all that is in Firestore's cache.
  if (toldCount !== toldBefore || dataSnap.metadata.fromCache) {
    return;
  }

  latestCompanionDoc = compSnap?.exists()
    ? (compSnap.val() as CompanionDoc)
    : null;
  takeSnapshot(dataSnap);
};
