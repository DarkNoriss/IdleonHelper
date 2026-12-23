import { dlopen } from "bun:ffi";
import { appendFileSync } from "node:fs";
import { call, now } from "./g";
import { find, info } from "./win";
const u = dlopen("user32.dll", {
  MoveWindow: {
    args: ["ptr", "i32", "i32", "i32", "i32", "i32"],
    returns: "i32",
  },
  RedrawWindow: { args: ["ptr", "ptr", "ptr", "u32"], returns: "i32" },
  ShowWindow: { args: ["ptr", "i32"], returns: "i32" },
}).symbols;
const out =
  process.env.LOCALAPPDATA +
  "/com.idleon.helper/dev-corpus/2026-12-23-cold-start/start/log.txt";
const log = (m: string) => {
  console.log(now(), m);
  appendFileSync(out, `${now()} nudge: ${m}\n`);
};
const h = find()!;
const [x, y] = info(h).at as [number, number];
const see = async (what: string) => {
  for (const w of [100, 1500, 3000]) {
    await Bun.sleep(w);
    const r = await call("snapshot");
    log(
      `${what} -> ${r.status} ${r.status === 200 ? r.body.path : r.body.error}`
    );
    if (r.status === 200) process.exit(0);
  }
};
u.MoveWindow(h, x, y, 1000, 620, 1);
await Bun.sleep(500);
u.MoveWindow(h, x, y, 960, 572, 1);
await see("resize and back");
u.RedrawWindow(h, null, null, 0x1 | 0x4 | 0x80 | 0x100);
await see("RedrawWindow");
u.ShowWindow(h, 6);
await Bun.sleep(1500);
u.ShowWindow(h, 9);
await see("minimise and restore");
log("still black " + JSON.stringify(info(h)));
