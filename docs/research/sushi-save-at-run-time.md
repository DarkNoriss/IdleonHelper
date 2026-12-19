# Where the Save lives at run time, and how a Script or the dev command server could read it live

Ticket: [#210](https://github.com/DarkNoriss/IdleonHelper/issues/210), map [#205](https://github.com/DarkNoriss/IdleonHelper/issues/205). Read from `main` at `7e61b45`, plus a look at the game's own data folder on the supervisor's PC (2026-12-19, game running, app not running).

## What holds the Save today, and in which process

**Only the view holds it.** The Bun main process has no copy, no Firebase client and no Firebase session.

- Sign-in: the main process runs Google's device flow and hands the view a Google `id_token` (`src/bun/auth/auth-rpc.ts:18-55`, `src/bun/auth/google-device-flow.ts`). It keeps nothing: no refresh token, no Firebase user. The view turns the `id_token` into a Firebase session (`signInWithCredential`, `src/mainview/providers/auth-provider.tsx:84-86`) persisted in the view's localStorage (`browserLocalPersistence`, `src/mainview/firebase/client.ts:15`).
- Subscription: on sign-in the view opens two live listeners (`src/mainview/firebase/cloudsave-subscription.ts:55-112`): Firestore `_data/{uid}` (the game state, flat keys such as `Sushi`, values JSON strings that the parsers `JSON.parse`, `src/parsers/sushi-station.ts:40,127`) with `includeMetadataChanges`, and Realtime Database `_comp/{uid}` (companions). Either firing rebuilds one envelope `{ data, companion, lastUpdated, ... }`.
- Store: the envelope goes to the zustand `raw-json` store as a string plus its parse (`src/mainview/store/raw-json.ts`), **persisted to the view's localStorage**, so after a restart the pages show the last Save before the first snapshot lands. `GameDataProvider` parses it per feature (`parseSushiStation`, `src/mainview/providers/game-data-provider.tsx`).
- `src/parsers/*` and `src/types/*` are plain TS and already imported by Bun Scripts (e.g. `sushi-station-upgrader.ts`, the construction and compass Scripts), so the main process could parse a Save it held.

## How fresh it is

- `lastUpdated` is the cloud doc's own `lastUpdated` field, the time the game wrote it; when absent the envelope falls back to `Date.now()` (`cloudsave-subscription.ts:36-39`). It goes to the connection store, and `isStale` is Firestore's `fromCache` flag (`:69-70`).
- Firestore pushes each new cloud write to the listener, so the view's copy is as fresh as **the game's last cloud write**, not as the live game. How often the Steam game writes to the cloud on its own is **not in our code and not measured**: unknown.
- Measured on the supervisor's PC: the Steam game writes a full **local** save every **~177 s** (2 min 57 s, 40 writes 01:28-03:21 in its LevelDB `LOG`, one off-cycle at 01:35:10). Whether each local write is also a cloud write is unknown; a live check is to log the view's `lastUpdated` for 15 minutes next to that `LOG`.
- `refreshCloudsave` (`cloudsave-subscription.ts:117-136`) is a one-shot re-read for the raw-data page after a manual clear; it fetches the same cloud doc and cannot be fresher than the last cloud write.

## What the cloudsave Script does

`general.cloudsave.run` and `general.closeAndCloudsave` (`src/bun/scripts/general/cloudsave/`) read nothing. They **make the game write**: open the Players menu, find the active character (`currently_playing` template, page 1 then 2), click "player menu and cloudsave" to drop to the main menu (the game saves on the way out), click the same character's feet and Play. The new cloud write reaches the view through the normal subscription.

Cost for Sushi: it leaves the station and the game world, so a Script must reopen the station and turn Tier Vision on again afterwards; it is several template waits plus a character reload (seconds, not milliseconds). Usable now and then (before an upgrade plan), not per decision.

## How Scripts get Save data today: Run args

- A page computes what the Script needs from the parsed Save and passes it as Run args at enqueue (`RunBtn` `getArgs`, `src/mainview/components/terminal/run-btn.tsx:72-73`). The Sushi upgrader gets `[UpgraderStep[], dryRun]` this way (`src/types/scripts.ts`, `upgrade-optimizer.tsx`).
- `RunBtn` also publishes its current args on every change (`scriptConfigsPublish`, `run-btn.tsx:57-59`) into the main process `scriptConfigs` state (`src/bun/rpc.ts:132-135`). The dev command server's `POST /run` without `args` falls back to them (`src/bun/dev/index.ts:230`). That is the only Save-derived data the main process sees, and only for a page that is mounted.
- Freshness gate (`src/mainview/hooks/use-upgrader-freshness-gate.ts`): after a gated Script goes running → idle, the view stamps `lastRunAt` and locks the Run button until a cloud write with `lastUpdated > lastRunAt` arrives. Used by the Sushi, compass, grimoire and tesseract upgraders. So the user, or a cloudsave, has to make the game write before the next plan.
- The dev command server (`src/bun/dev/command-server.ts`) has no Save endpoint today.

## Constraints that shape the options

- The view lives as long as the app: closing the main window quits it (`exitOnLastWindowClosed`, `src/bun/index.ts`), so a view-held Save is there whenever a Script runs, once the user is signed in and the first snapshot (or the persisted copy) is in.
- RPC today: view → Bun requests and messages; Bun → view **messages only** (`webview.requests` is empty in `src/shared/rpc-schema.ts`); Bun-to-view requests would use `maxRequestTime: 10_000` (`src/bun/rpc.ts:101`).
- ADR 0005: the board is read from the Game window; the Save only cross-checks it. So what a long-running Script needs from the Save is the slow-moving part: upgrade levels, Research level, Fires, Plates, owned Slots, highest Tier, bucks for the reserve. Its own purchases make even those stale until the next cloud write, so Auto has to track what it changed itself either way.

## Options for a long-running Script (Auto) and the dev command server

| Option | How | Freshness | Cost |
| --- | --- | --- | --- |
| A. Push from the view | A new view → Bun message `saveChanged` sent from the raw-json store on each new envelope; the main process keeps the latest envelope and `lastUpdated` in one module; Scripts read it through their context; the dev server answers `GET /save[?key=]` from it | Last cloud write, seconds after it lands | One new message and one main-side holder; the whole Save crosses the RPC per cloud write (every few minutes; size unmeasured, the game's local copy is ~5 MB serialized); a second copy in memory; nothing until the view has a Save |
| B. Ask the view on demand | A new Bun → view request `saveGet({ key? })` answered from the raw-json store | Same as A | First Bun → view request in the schema; one round trip per read, only the asked key crosses; the 10 s timeout; nothing stored in main |
| C. Run args per Run (today) | Page computes args at enqueue | Frozen at enqueue | Free, but a Run of hours never sees a newer Save; the dev server only gets args a mounted page last published |
| D. Main process owns Firebase | Move or duplicate auth and the subscription into Bun | Same as A | Keep a refresh token on disk, run the Firebase SDK under Bun, two listeners on one account or a move of all pages to RPC: an ADR-sized rework |
| E. Read the game's local save | Bun reads `%APPDATA%/legends-of-idleon/Local Storage/leveldb`: the newest `*.log` holds key `mySave` (one write rotates the log), a Haxe-serialized save that includes `Sushi` (`y5:Sushiaai23i56...`, `Sushi[0]` first) | Last local write, every ~177 s, works signed out and without the view | A LevelDB log reader (32 KB block framing, Chromium's localStorage value prefix) plus a Haxe unserializer; a shape unlike the cloud JSON, so the parsers need an adapter; breaks on a game or Electron storage change; races the game's log rotation |
| F. Force a cloud write | Run the cloudsave flow, wait for `lastUpdated` to move, then A or B | As fresh as the game | Leaves the station and reloads the character each time; fine before a rare decision, never per Merge |

Notes on the table:

- A and B differ only in who starts the transfer; both reuse the view's subscription and auth unchanged and serve both Auto and the dev server. B moves only the key asked for and keeps a single copy; A lets a Script read synchronously and lets the dev server answer while the view is busy.
- E is the only source that is independent of sign-in and of the view, and its cadence (~3 min) is known; its parsing cost and fragility are the price. It also gives a second clock to compare the cloud against.
- C stays right for one-shot Scripts whose plan the user sees before running (the upgraders).
- The game was launched once with remote debugging (`%APPDATA%/legends-of-idleon/DevToolsActivePort`, dated May 2025, stale). Attaching to the game process was not considered: it is not the Game seam and not background input.

## Unknowns

- The Steam game's own cloud-write cadence, and whether it matches the ~177 s local write.
- The size of the cloud `_data/{uid}` document (cost of option A per write).
- Electrobun's limits on one RPC payload (`node_modules` absent in this worktree; not checked).
