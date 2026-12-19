# Read the Save from the game's local save (#224)

Question: is the game's local save (`mySave` in its LevelDB) 1:1 with the cloud Save, and can
it replace Firebase (and Google sign-in) as the source of the Save?

Prototype: `prototypes/local-save-224/` on this branch (Bun, read-only). Measured on the
supervisor's PC with the Steam build of 2026-12-19 (builder tag `CSver` 35.05).

## Short answer

- **Not 1:1, but it can be converted.** The local save holds the game's runtime attributes
  (258 of them, with internal names such as `OptionsListAccount`), not the cloud keys (such as
  `OptLacc`). One game function, `_customBlock_CloudSAVE` (30 KB minified in `N.js`), builds
  the cloud doc from those attributes, and then the Steam wrapper's Firebase bridge reshapes
  the entries. Running that builder on the local attributes, once per character, gives **793
  of the cloud's 808 keys, all in the same shape**. The cloud copy was 2 hours older than the
  local one. Even so, 643 keys are equal value for value, and the other 150 differ only by
  game progress in between (details below).
- **It does not hold everything the app reads.** Companions (the `_comp/{uid}` doc in the
  Realtime Database) are not in the local save at all: the wrapper fetches them from the
  server when it needs them. The alchemy, research-grid and Sushi Station parsers read them
  (Spirit Reindeer, companion 27, doubles an arcade bonus; companion 88 adds to Prisma). The
  server writes the 15 keys that only the cloud has (`bon_*`, `bun_*`, `ServerGems`). The app
  reads the same flags inside `BundlesReceived`, which the local save has.
- **Reading it while the game runs is safe.** 1245 reads of the live folder over 12 minutes
  all succeeded, at 77 ms each (p95 101 ms). No truncated record was seen. Once, compaction
  deleted a file between listing the folder and reading it, which did no harm.
- **It is fresher, but not by much.** The game writes the local save every ~177 s, and also
  right after every cloud write. It writes the cloud after 240 game seconds outside dungeons.
  So the local save is always at least as fresh as the cloud, and about 1 minute fresher on
  average.

## How the two saves relate (from `N.js`)

- `saveGame("mySave")` (Stencyl) serializes every savable game attribute with Haxe's
  `Serializer` into an openfl SharedObject. That is one localStorage key of the game's page:
  `file://…/app.asar/distBuild/static/game/index.html` plus `mySave`. The value is ~5.15 MB
  of Latin-1 text: a Haxe anonymous object at the top, 3564 StringMaps inside, and URL-encoded
  strings.
- `_customBlock_CloudSAVE` builds the cloud doc with about 650 `addSaveEntry*` calls. Along
  the way it:
  - renames keys (`OptionsListAccount`→`OptLacc`, `StampLevel`→`StampLv`,
    `FurnaceLevels`→`ForgeLV`);
  - splits arrays (`PostOfficeInfo[0]`→`PostOfficeInfo0`);
  - writes JSON strings (`Sushi`, `Research` and 113 more);
  - writes sparse maps (`IMm_N`, `ObolInvMAP_N`) and per-character `_N` keys.
- The builder writes all the per-character keys of the **active** character from the
  top-level attributes. For the other characters it writes only a few keys (inventory,
  equipment, traps, respawn), from `PlayerDATABASE`. `PlayerDATABASE` holds all 11
  characters with 52 fields each; `_customBlock_add_new_player_to_database` writes it, so its
  field list maps each field back to its attribute. The adapter swaps each character in and
  runs the builder again to get the rest (`Lv0_N`, `Exp0_N`, `SL_N`, ...).
- What the bridge does was seen by diffing, because `lib/firebase.js` is obfuscated:
  - maps and sparse lists are stored as JSON strings;
  - an array inside a list becomes `{ "0": v, ..., "length": n }`, the `SparseArray` shape in
    `src/types/raw-json.ts`, because Firestore has no nested arrays.
- The builder reads two things back from the cloud doc it last loaded. It reads `SL_N` and
  `SLpre_N` so it can write zeros for skills that dropped to 0, and it reads `CharSAVED_N`.
  Without the cloud doc those zero entries are left out, and a reader treats a missing entry
  the same as a zero.
- Cadence: a once-per-second tick bumps `CloudsaveTimer` and `CloudSaveCD[0]`. Once the
  counter passes 240 and the character is not in a dungeon map, the game writes the cloud and
  then the local save. The local save is also written on its own timer: the LevelDB `LOG`
  shows a flush every 176.98 s, exactly. `CloudsaveTimer` is in both saves and counts game
  seconds, so it puts a local copy and a cloud copy in order directly.

## The diff (2 h apart: cloud `CloudsaveTimer` 27947656, local 27954591)

| Result            | Keys | What                                                                                                                 |
| ----------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| equal             | 643  | every kind of entry, including `BundlesReceived` and `Lv0_N` of 10 characters                                        |
| values differ     | 128  | 42 account keys that change with play (`Sushi`, `OptLacc`, `Research`, `Gaming`, farming, breeding, ...) and 86 per-character keys |
| structure differs | 22   | quest maps with one more NPC locally, and buffs that had expired (`BuffsActive_N`)                                   |
| shape differs     | 0    |                                                                                                                      |
| local only        | 0    |                                                                                                                      |
| cloud only        | 15   | `bon_*`, `bun_*`, `ServerGems`: the server writes these, not the game                                                |

The 86 per-character differences are the same keys repeated for each idle character (`Exp0`,
`KLA`, `OptL`, `SM`, `AnvilPA`, `PldTraps`, `RespTime`). The game updates idle characters in
`PlayerDATABASE` while another character is played, but the builder sends only part of that
to the cloud. So for idle characters the local save is probably the fresher of the two.

This was not checked against a cloud copy from the same moment. The app was not running, so
the only cloud copy was its persisted store, 2 h older than the local save. Settling it takes
one run of `diff.ts` with the app open in dev mode.

Found along the way: the Firestore doc has **no `lastUpdated` field**. `rebuildEnvelope` then
falls back to `Date.now()`, so the envelope's `lastUpdated` is the time the view built the
envelope, not the time the game wrote the cloud. ADR 0007 and #213 read it as the game's cloud
write time. `CloudsaveTimer` is the game's own clock, and it is in both saves.

## Reading while the game runs

- The value is bigger than LevelDB's write buffer, so each write goes to a fresh `.log`.
  At the next write that log is flushed to a ~2.15 MB Snappy `.ldb`, and every 4th flush
  compacts the tables and deletes the old ones. At any time 2-4 copies of `mySave` are on
  disk, and the one with the newest sequence number wins.
- The game holds `LOCK` exclusively, so the reader never opens it. Every other file can be
  opened for reading while the game runs.
- Partial writes: each log record carries a length and a CRC32C. A record that is not fully
  written yet is skipped, and the previous copy (in a `.ldb`) is read instead. This never
  happened in 1245 reads.
- A file deleted between listing and reading (compaction) happened once. Skipping that file
  was enough, because a newer copy was already in a fresh `.ldb`. A real reader would retry
  the whole read once on ENOENT.
- Cost: one read covers ~10 MB of files, Snappy, the CRCs and unserializing 5 MB, and takes
  77 ms p50, 119 ms at most. A real reader would watch the folder for a new `.log` instead of
  polling.

## What a real reader would take

- A LevelDB reader (~250 lines with Snappy and CRC) and a Haxe unserializer (~120 lines).
  Both formats are stable: Chromium localStorage, and Haxe `Serializer`.
- The adapter, built one of two ways:
  1. **Run the game's own builder**, as the prototype does. It extracts
     `_customBlock_CloudSAVE` from the installed `N.js` and runs it with shims for 8 minified
     helpers (`a.engine`, `t.addSaveEntry*`, `c.asNumber`, `D.mapCount`, ...). This is small
     (~150 lines) and follows game updates for free. On the other hand, it runs code taken
     from the game install, and a game build that renames a helper breaks it. It would fail
     loudly, not silently.
  2. **Port the mapping by hand**: about 650 entries plus the per-character swap, checked
     against the cloud again after every game update. No outside code runs, but the mapping
     goes out of date silently.
- Companions stay on Firebase either way.
- It works only on the PC where the game runs, and only for the account last played there.
  Today the app's pages work from any PC and while the game is closed (from the cloud or the
  persisted copy). A local-only app would show the last local save of whoever played last.

## Where the game keeps companions (follow-up)

The supervisor asked: the game computes every companion bonus, so does it keep companions
anywhere on disk next to `mySave`? Read from the installed `N.js`, `lib/firebase.js` and
`index.html` (Steam build of 2026-12-19), and from the game's profile folder. Values were never
printed.

- **Where they come from.** The wrapper's bridge (`lib/firebase.js`) subscribes to the
  Realtime Database at `_comp/{uid}` with `.on("value")` when the account logs in. It keeps the
  doc only in JS variables (`l`, the owned list of `"id,…,level"` strings, and `s`, `x`, `y`,
  ...). The game reads it through bridge calls such as `getCompanionInfoMe()`. It uses the
  Firebase v8 web SDK, loaded from gstatic, with no offline persistence, so the Realtime
  Database keeps nothing on disk.
- **How the bonuses are computed.** On scene setup the game turns `getCompanionInfoMe()` into
  `DNSM.CompanionLVz` (levels) and `DNSM.CompanionBon` (id → `CompanionDB[id][2]`, or
  `[11]` once levelled). Then it adds the ids in `OptionsListAccount[606]`: those are companions
  unlocked with Pet Bonus Tokens through trades, and they are already in the local save and in
  `OptLacc`. Every bonus lookup goes through `_customBlock_Companions(id)`, which reads
  `DNSM.CompanionBon`.
- **Why it is not in `mySave`.** `DNSM` stands for "do not save map". `_customEvent_LocalSave`
  (and the save at character switch) moves `DNSM`, `CustomLists`, `DummyNumbersStatManager` and
  the other derived maps aside, calls `saveGame("mySave")`, and then puts them back. The saved
  `DNSM` holds only `SavePlDN`, measured on the live save: no `CompanionBon`, no
  `CompanionLVz`. The cloud-save builder writes no companion key either.
- **The rest of the profile.**
  - Local Storage holds `mySave`, Firebase host and sentinel keys, and ~1.4k empty numeric
    keys.
  - Session Storage holds no companion data.
  - IndexedDB holds only `firebase:authUser`, the game's Google sign-in with its refresh
    token.
  - No log or cache file has companion data: the bridge only `console.error`s the snapshot,
    and the console is not kept on disk.
- **Ways to get them without our own sign-in, all rejected:**
  - Take the game's refresh token from its IndexedDB and query `_comp/{uid}` ourselves. That
    reuses another app's credential.
  - Read `DNSM.CompanionBon` from the running game through a remote-debugging port. That
    needs a changed Steam launch option, and it means driving the game's process.

So companions exist only in the Realtime Database and in the running game's memory. Nothing on
disk is as reliable as `mySave` for them. Two things make this cheaper than it looks:

- Companions change rarely, only when the player opens a companion box, trades or levels one.
- The app already persists the last `_comp` doc with the Save in `raw-json-storage`.

So "local save first" can take companions from the last Firebase copy, cached, and refresh
them whenever sign-in is available.

## Options for the supervisor

- **A. Keep Firebase as it is (ADR 0007 stands).** Nothing to build. Scripts get a Save as
  fresh as the last cloud write (~4 min).
- **B. Local save first; Firebase for companions and as the fallback.** The holder of
  ADR 0007 takes the local save when the game runs on this PC (fresher, and Scripts need no
  sign-in) and the cloud otherwise. Companions always come from Firebase. This replaces part
  of ADR 0007.
- **C. Local save only; drop Google sign-in.** Companions are lost, so three parsers give
  wrong bonuses. The app also stops working unless the game is installed on this PC and was
  last played there by this account.

Recommendation: **B, but not now.** The local save is a sound source for Scripts: it has
everything they read except companions, it is safe to read, it is a little fresher, and it
needs no sign-in. That makes it worth having as the holder's first source. It cannot replace
Firebase, because companions exist only in the cloud. It gains Sushi Auto about 1 minute of
freshness, and Auto reads fast values from the screen anyway (ADR 0005). So it is not on the
critical path of this map, and it fits as its own small spec after the Sushi rewrite.
