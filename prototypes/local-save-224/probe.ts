// PROTOTYPE (#224): first look. Prints key names, counts and timings only.
import { latest, localStorageString, readAll, versions } from "./leveldb";
import { unserialize } from "./haxe";

const [gameDir, appDir] = process.argv.slice(2);
let t = performance.now();
const g = readAll(gameDir!);
console.log("game leveldb read ms", Math.round(performance.now() - t), JSON.stringify(g.stats));
const vs = versions(g.entries, "mySave");
console.log("mySave versions on disk:", vs.map((v) => `${v.file}#${v.seq} ${v.value?.length ?? "del"}B`).join(", "));
const ms = latest(g.entries, "mySave")[0]!;
t = performance.now();
const str = localStorageString(ms.value!);
const counts = {};
const save = unserialize(str, counts) as Record<string, unknown>;
console.log("unserialize ms", Math.round(performance.now() - t), "chars", str.length, counts);
const keys = Object.keys(save);
console.log("mySave top-level attrs:", keys.length);
console.log(keys.slice(0, 400).join(" "));

if (appDir) {
  const a = readAll(appDir);
  const rj = latest(a.entries, "raw-json-storage");
  console.log("app entries", a.entries.length, "raw-json-storage found", rj.length, rj.map((e) => e.key.toString("latin1").replace(/[^\x20-\x7e]/g, ".")));
  const env = JSON.parse(JSON.parse(localStorageString(rj[0]!.value!)).state.rawJson);
  console.log("envelope keys", Object.keys(env), "data keys", Object.keys(env.data).length, "companion keys", env.companion ? Object.keys(env.companion) : null);
}
