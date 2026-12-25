// PROTOTYPE (#637). Usage: bun read-local-save.ts <out json>
// Writes every version of the game's Local save its files still hold, oldest first,
// as one JSON array. Read only; never opens LOCK. The output is the account's: never commit it.
import { readdirSync, readFileSync } from "node:fs";
import { unserializeHaxe } from "../../src/bun/local-save/haxe";
import { logEntries, tableEntries } from "../../src/bun/local-save/leveldb";
import { localSaveDir } from "../../src/bun/local-save/local-save";

const dir = localSaveDir();
const found = readdirSync(dir)
  .filter((f) => /^\d+\.(log|ldb|sst)$/.test(f))
  .flatMap((f) => {
    const bytes = readFileSync(`${dir}/${f}`);
    return [...(f.endsWith(".log") ? logEntries(bytes) : tableEntries(bytes))];
  })
  .filter((e) => e.value && e.key.subarray(-7).toString("latin1") === ":mySave")
  .sort((a, b) => Number(a.sequence) - Number(b.sequence));
const saves = found.map(({ value }) => unserializeHaxe(value!.toString(value![0] === 1 ? "latin1" : "utf16le", 1)));
await Bun.write(process.argv[2]!, JSON.stringify(saves, (_, x) => (x instanceof Map ? Object.fromEntries(x) : typeof x === "bigint" ? String(x) : x)));
console.log(saves.length, "versions");
