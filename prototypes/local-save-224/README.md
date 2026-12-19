# PROTOTYPE: read the Save from the game's local save (#224)

Throwaway. Never merged. Answers "Read the Save from the game's local save: is it 1:1 with the
cloud Save, and can it replace Firebase?". The write-up is
`docs/research/local-save-224.md` on this branch.

Everything here only reads: the game's LevelDB (never its `LOCK`), the app's LevelDB copy, and
`N.js` inside the installed `app.asar`. The scripts print key names, kinds and counts, never a
value.

- `leveldb.ts`: log and SSTable reader with Snappy and CRC checks, ~250 lines.
- `haxe.ts`: Haxe unserializer for the openfl SharedObject the game writes.
- `adapter.ts`: runs the game's own cloud-save builder (`_customBlock_CloudSAVE`, read out of
  `N.js`) on the local attributes, once per character, with shims for its helpers and for what
  the wrapper's Firebase bridge does to the entries.
- `diff.ts`: diffs the adapted local save with the cloud Save in the app's `raw-json-storage`.
- `watch.ts`: reads the live LevelDB in place in a loop to see rotation and compaction.

```sh
# copies of the two LevelDB folders, never the live app profile
bun prototypes/local-save-224/diff.ts <game leveldb copy> <app leveldb copy> "<Steam>/Legends of Idleon/resources/app.asar"
bun prototypes/local-save-224/watch.ts "%APPDATA%/legends-of-idleon/Local Storage/leveldb" 12 500
```
