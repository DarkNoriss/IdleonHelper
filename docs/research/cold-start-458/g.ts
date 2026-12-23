import { createHash } from "node:crypto";
// usage: bun g.ts <op> [json args] [--save path]
import { readFileSync, copyFileSync } from "node:fs";
const D = process.env.LOCALAPPDATA + "/com.idleon.helper/dev";
export const call = async (
  op: string,
  args: unknown[] = [],
  frame?: string
) => {
  const p = readFileSync(D + "/dev-port", "utf8"),
    t = readFileSync(D + "/dev-token", "utf8");
  const r = await fetch(`http://127.0.0.1:${p}/game/${op}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}` },
    body: JSON.stringify(frame ? { args, frame } : { args }),
  });
  return { status: r.status, body: (await r.json()) as any };
};
export const md5 = (f: string) =>
  createHash("md5").update(readFileSync(f)).digest("hex").slice(0, 8);
export const now = () => {
  const d = new Date();
  return (
    d.toLocaleTimeString("pl-PL") +
    "." +
    String(d.getMilliseconds()).padStart(3, "0")
  );
};
if (import.meta.main) {
  const a = process.argv.slice(2),
    i = a.indexOf("--save"),
    save = i < 0 ? undefined : a.splice(i, 2)[1],
    f = a.indexOf("--frame"),
    frame = f < 0 ? undefined : a.splice(f, 2)[1];
  const t0 = now(),
    r = await call(a[0]!, a[1] ? JSON.parse(a[1]) : [], frame);
  console.log(t0, "->", now(), r.status, JSON.stringify(r.body));
  if (save && r.body?.path) {
    copyFileSync(r.body.path, save);
    console.log("  saved", save, md5(save));
  }
}
