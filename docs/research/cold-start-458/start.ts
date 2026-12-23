import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
} from "node:fs";
import { call, md5, now } from "./g";
import { find, info, running } from "./win";
const out =
  process.env.LOCALAPPDATA +
  "/com.idleon.helper/dev-corpus/2026-12-23-cold-start/start";
mkdirSync(out, { recursive: true });
const steam = "C:/Program Files (x86)/Steam/",
  clog = steam + "logs/console_log.txt";
const t = Date.now(),
  log = (m: string) => {
    const l = `${now()} +${((Date.now() - t) / 1000).toFixed(2)} ${m}`;
    console.log(l);
    appendFileSync(out + "/log.txt", l + "\n");
  };
if (find() || running()) throw "game already there";
let pos = readFileSync(clog).length;
Bun.spawn([steam + "steam.exe", "-applaunch", "1476970"], {
  stdio: ["ignore", "ignore", "ignore"],
}).unref();
log("steam.exe -applaunch 1476970");
let geo = "",
  err = "",
  hash = "",
  n = 0,
  procs = "";
(async () => {
  while (!existsSync(out + "/stop")) {
    const o = await new Response(
      Bun.spawn([
        "tasklist",
        "/FI",
        "IMAGENAME eq LegendsOfIdleon.exe",
        "/FO",
        "CSV",
        "/NH",
      ]).stdout
    ).text();
    const p = [...o.matchAll(/"LegendsOfIdleon.exe","(\d+)"/g)]
      .map((m) => m[1])
      .sort()
      .join(",");
    if (p !== procs) {
      procs = p;
      log("processes " + (p || "none"));
    }
    const b = readFileSync(clog);
    if (b.length > pos) {
      for (const l of b.subarray(pos).toString().split("\n"))
        if (/1476970|Game/.test(l)) log("steam: " + l.trim());
      pos = b.length;
    }
    await Bun.sleep(200);
  }
})();
while (!existsSync(out + "/stop") && Date.now() - t < 25 * 60000) {
  const h = find();
  const g = h ? JSON.stringify(info(h)) : "no window";
  if (g !== geo) {
    geo = g;
    log("window " + g);
  }
  if (!h) {
    await Bun.sleep(50);
    continue;
  }
  const a = Date.now(),
    r = await call("snapshot");
  if (r.status !== 200) {
    const e = JSON.stringify(r.body);
    if (e !== err) {
      err = e;
      log("no Frame: " + e);
    }
    await Bun.sleep(100);
    continue;
  }
  err = "";
  const m = md5(r.body.path),
    same = m === hash;
  hash = m;
  const name = `${String(n++).padStart(4, "0")}-${((a - t) / 1000).toFixed(1)}s.png`;
  if (!same) copyFileSync(r.body.path, `${out}/${name}`);
  log(`frame ${name} ${m}${same ? " same" : ""} took ${Date.now() - a} ms`);
  await Bun.sleep(150);
}
log("capture ends");
