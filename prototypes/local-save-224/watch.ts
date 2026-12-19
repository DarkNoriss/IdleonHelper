// PROTOTYPE (#224): reads the game's LIVE LevelDB in place, read-only (never
// the LOCK), every `interval` ms for `minutes`, and logs what each read saw:
// errors, truncated log tails, which file served mySave, and its game clock.
//   bun watch.ts <live leveldb dir> <minutes> <interval ms>
import { readdirSync } from "node:fs";
import { HxMap, unserialize } from "./haxe";
import { latest, localStorageString, readAll } from "./leveldb";

const [dir, minutes = "10", interval = "1000"] = process.argv.slice(2);
const end = Date.now() + Number(minutes) * 60_000;
let lastSeq = -1n;
const tally = { reads: 0, ok: 0, readErrors: 0, parseErrors: 0, truncatedTail: 0, badRecords: 0, fileErrors: 0, newVersions: 0 };
const times: number[] = [];
while (Date.now() < end) {
  const t0 = performance.now();
  tally.reads++;
  try {
    const { entries, stats } = readAll(dir!);
    if (stats.truncatedLogTail) tally.truncatedTail++;
    tally.badRecords += stats.badLogRecords;
    const fe = stats.files.filter((f) => f.error);
    tally.fileErrors += fe.length;
    const e = latest(entries, "mySave")[0]!;
    const attrs = unserialize(localStorageString(e.value!)) as Record<string, unknown>;
    tally.ok++;
    times.push(performance.now() - t0);
    if (e.seq !== lastSeq) {
      tally.newVersions++;
      const gt = (attrs.TimeAway as HxMap).h.GlobalTime;
      console.log(
        new Date().toISOString(),
        `seq ${e.seq} from ${e.file}`,
        `CloudsaveTimer ${attrs.CloudsaveTimer} GlobalTime ${gt}`,
        `files ${readdirSync(dir!).filter((f) => /\.(log|ldb)$/.test(f)).join(",")}`,
        fe.length ? `fileErrors ${fe.map((f) => f.name + ":" + f.error!.slice(0, 40)).join(";")}` : "",
        stats.truncatedLogTail ? "TRUNCATED-TAIL" : ""
      );
      lastSeq = e.seq;
    }
  } catch (err) {
    tally.readErrors++;
    console.log(new Date().toISOString(), "READ FAILED", String(err).slice(0, 120));
  }
  await Bun.sleep(Number(interval));
}
times.sort((a, b) => a - b);
console.log(JSON.stringify(tally), "ms p50", Math.round(times[times.length >> 1]!), "p95", Math.round(times[Math.floor(times.length * 0.95)]!), "max", Math.round(times.at(-1)!));
