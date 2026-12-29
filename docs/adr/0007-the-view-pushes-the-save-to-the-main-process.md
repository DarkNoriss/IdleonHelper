# The view pushes each new Save to the main process, which keeps the latest one

_Amended by ADR 0011: the holder stays, but its Save comes from the game's Local save first, with the cloud save as fallback, and the "Read the game's own local save" option below is no longer rejected. `lastUpdated` turned out not to be the game's cloud write time (#224)._

Scripts that run for hours (Sushi Auto) and the dev command server need the Save while they run, but only the view holds it: the view owns the Firebase session and its live listeners. The view sends every new Save to the main process as it lands, and the main process keeps the latest copy with its freshness (`lastUpdated`, the time the game wrote it to the cloud; when the main process got it; whether Firestore served it from cache). A Script reads that copy through its context, not through the Game, and the dev command server answers `GET /save` and `GET /save/<key>` from it. The Save is never fresher than the game's last cloud write, so a Script tracks the changes it made itself on top of it until a newer Save shows them.

## Considered Options

- **The main process asks the view on demand.** Rejected. It would be the first request from the main process to the view, every read would wait on a round trip with a 10 s timeout, and a Script would get nothing while the view is busy. Pushing costs one copy of the Save in memory and one transfer per cloud write, every few minutes.
- **Run args only (as the upgraders do).** Kept for one-shot Scripts whose plan the user sees before running, rejected for long Runs: args are frozen at enqueue, so a Run of hours never sees a newer Save.
- **Firebase in the main process.** Rejected. It means keeping a refresh token on disk and running a second subscription on the same account, or moving every page to RPC, for no fresher data than the view already has.
- **Read the game's own local save** (`mySave` in its LevelDB, written every ~3 min). Rejected for now. It works without sign-in, but needs a LevelDB log reader, a Haxe unserializer and an adapter to the cloud shape, and it breaks on any change to the game's storage.
- **Force a cloud write before reading.** Not a source of its own: it leaves the Sushi Station and reloads the character, so it is for a rare decision a user starts, never a step of Auto.

## Consequences

- Until the view has a Save (signed out, or before the first snapshot or the persisted copy loads), the holder is empty: a Script that needs the Save says so and stops, and `/save` answers 503.
- **A Save and its mark go together (#805).** The mark says whether a Save is kept from before or the server's. An old Save is never sent as the server's, and the server's Save that takes the place of one from Firestore's cache, as on a reconnect, is sent once, as live. Sent as kept first, it would count as one of unknown age, and whoever waits for a new Save would not take it when the mark is cleared: a cleared mark alone reaches only `onLive`. When the server's Save is the first that Firebase gives, as at most app starts, it is still sent as kept and then as live, on purpose: it can be from before the start. After one from Firestore's cache it is sent once, as live, and the first game clock of ADR 0091 is that Save's, not the cached one's. That order needs a persistent Firestore cache, which the app does not turn on (`getFirestore(app)` in `firebase/client.ts`), so it is not expected; this rests on what is known of the library, not on a trial.
- The holder tells nobody when a live Save turns kept with the same text. The view builds the envelope again when Firestore goes offline, with a new `lastUpdated`, so that Save comes as a new one, which `onSave` tells. Only a missing document leaves the text as it was.
- The Save is not part of the Game seam. A Recording of a Run stores the Save it read, so replay sees the same Save.
