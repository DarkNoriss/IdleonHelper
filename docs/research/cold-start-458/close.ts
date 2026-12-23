import { now } from "./g";
import { close, find, info, alive, running, files } from "./win";
const pids = process.argv.slice(2).map(Number);
const h = find();
if (!h) throw "no window";
const i = info(h);
console.log(now(), "window", JSON.stringify(i));
if (!pids.includes(i.pid!)) throw "wrong pid";
console.log(now(), "files", files());
const t = Date.now();
console.log(now(), "WM_CLOSE posted", close(h));
const left = new Set(pids);
let w = true;
while (Date.now() - t < 40000 && (left.size || w)) {
  if (w && !find()) {
    w = false;
    console.log(now(), `+${Date.now() - t} ms window gone`);
  }
  for (const p of left)
    if (!alive(p)) {
      left.delete(p);
      console.log(now(), `+${Date.now() - t} ms process ${p} gone`);
    }
  await Bun.sleep(20);
}
console.log(now(), "left", [...left]);
while (Date.now() - t < 60000 && running()) await Bun.sleep(200);
console.log(now(), `+${Date.now() - t} ms Steam Running`, running());
console.log(now(), "files", files());
