# The Save comes from the game's Local save first, with companions from a long-lived Companion cache

The game keeps its own copy of the account on the PC it runs on: `mySave`, Haxe-serialized in its LevelDB localStorage, written every ~177 s and right after each cloud write (#224). That copy becomes the **Save**'s primary source. The cloud save (Firestore `_data/{uid}`) stays as the fallback: on a PC without the game, while the **Local save** cannot be read, or before the game has written it. The holder in the main process (ADR 0007) stays the one place Scripts and the dev command server read the Save from; only where its Save comes from changes.

- **The adapter is the game's own builder.** The **Local save** holds the game's runtime attributes, not the cloud keys. The app turns it into the cloud shape by running the game's `_customBlock_CloudSAVE`, taken at run time from the user's installed `N.js` (inside `app.asar`), once per character from `PlayerDATABASE`, then the bridge's reshaping (maps as JSON strings, inner arrays as `{0..n, length}`). That game code is never committed to the repository and never shipped with the app. A game build that renames a helper the builder needs makes the adapter fail loudly, and the app falls back to the cloud save. Each new game build is checked once against a cloud copy (793 of 808 keys, 0 shape differences, on build 35.05).
- **Companions come from the Companion cache.** Companions (Realtime Database `_comp/{uid}`) are not on disk anywhere: the game keeps them only in memory (`DNSM`, "do not save map"). The app keeps the last `_comp` doc it fetched in a persisted **Companion cache** and reads companions from there. A manual refetch in the app fetches `_comp` once and replaces the cache (a player who got a new companion presses it). On sign-in the app refetches by itself only when the cache is older than a long named default (7 days). There is no live `_comp` listener. Companions unlocked with Pet Bonus Tokens are in the **Local save** itself (`OptionsListAccount[606]`, `OptLacc` in the cloud).
- **Freshness is the game's clock.** `CloudsaveTimer` (game seconds) is in both copies and orders them; the newer one wins. The envelope's `lastUpdated` is not the game's write time (the Firestore doc has none; it falls back to when the view built the envelope).

## Considered Options

- **Stay on the cloud save only (ADR 0007 as it was).** Rejected. It needs Google sign-in for any Save at all and lags the game by up to 4 min.
- **Replace Firebase and Google sign-in with the Local save.** Rejected. Companions exist only on Firebase and in the game's memory, so the alchemy, research-grid and Sushi Station parsers would give wrong bonuses, and the app would work only on the PC where this account last played.
- **Port the ~650 key mappings by hand.** Rejected. No outside code runs, but the mapping goes out of date silently on every game update, where the game's own builder follows it or fails loudly.
- **Reuse the game's sign-in token from its IndexedDB, or read the running game's memory.** Rejected. The first uses another app's credential; the second needs changed Steam launch options and drives the game.

## Consequences

- The app reads the game's LevelDB read-only and never opens its `LOCK`. A record that is not fully written is skipped by its CRC; a file compaction deletes mid-read means one retry.
- Building this is its own spec after the Sushi Station rewrite; nothing on the Sushi map waits for it (Auto reads its fast values from the screen, ADR 0005).
- A Companions page lists every companion with owned / not owned filters and holds the manual refetch.
