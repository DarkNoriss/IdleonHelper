import { now } from "./g";
import { alive, running, files } from "./win";
const ps = (id: number) =>
  Bun.spawnSync([
    "powershell",
    "-NoProfile",
    "-Command",
    `$p=Get-CimInstance Win32_Process -Filter 'ProcessId=${id}'; $p.Name + ' ' + $p.CreationDate.ToString('s')`,
  ])
    .stdout.toString()
    .trim();
const main = 238984,
  kids = [229588, 145392];
const who = ps(main);
console.log(now(), who);
if (who !== "LegendsOfIdleon.exe 2026-12-23T14:16:03")
  throw "not the frozen game";
const t = Date.now();
process.kill(main, "SIGKILL");
console.log(now(), "TerminateProcess main");
const left = new Set([main, ...kids]);
let r = 1;
while (Date.now() - t < 20000 && (left.size || r)) {
  for (const p of left)
    if (!alive(p)) {
      left.delete(p);
      console.log(now(), `+${Date.now() - t} ms process ${p} gone`);
    }
  if (r && !(r = running()))
    console.log(now(), `+${Date.now() - t} ms Steam Running 0`);
  await Bun.sleep(50);
}
console.log(now(), "left", [...left], "Running", r);
console.log(now(), "files", files());
