import { dlopen, ptr } from "bun:ffi";
import { readdirSync, statSync } from "node:fs";
const u = dlopen("user32.dll", {
  FindWindowW: { args: ["ptr", "ptr"], returns: "ptr" },
  PostMessageW: { args: ["ptr", "u32", "usize", "isize"], returns: "i32" },
  GetWindowThreadProcessId: { args: ["ptr", "ptr"], returns: "u32" },
  GetWindowRect: { args: ["ptr", "ptr"], returns: "i32" },
  GetClientRect: { args: ["ptr", "ptr"], returns: "i32" },
  GetDpiForWindow: { args: ["ptr"], returns: "u32" },
  IsWindowVisible: { args: ["ptr"], returns: "i32" },
  SetProcessDpiAwarenessContext: { args: ["isize"], returns: "i32" },
}).symbols;
u.SetProcessDpiAwarenessContext(-4);
const title = Buffer.from("Legends Of Idleon\0", "utf16le");
export const find = () => u.FindWindowW(null, ptr(title));
export const info = (h: any) => {
  const w = new Int32Array(4),
    c = new Int32Array(4),
    p = new Uint32Array(1);
  u.GetWindowRect(h, ptr(w));
  u.GetClientRect(h, ptr(c));
  u.GetWindowThreadProcessId(h, ptr(p));
  return {
    pid: p[0],
    at: [w[0], w[1]],
    size: [w[2]! - w[0]!, w[3]! - w[1]!],
    client: [c[2], c[3]],
    dpi: u.GetDpiForWindow(h),
    visible: u.IsWindowVisible(h),
  };
};
export const close = (h: any) => u.PostMessageW(h, 0x10, 0, 0);
export const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e.code === "EPERM";
  }
};
export const running = () => {
  const o = Bun.spawnSync([
    "reg",
    "query",
    "HKCU\\Software\\Valve\\Steam\\Apps\\1476970",
    "/v",
    "Running",
  ]).stdout.toString();
  return /0x1/.test(o) ? 1 : 0;
};
export const db =
  process.env.APPDATA + "/legends-of-idleon/Local Storage/leveldb";
export const files = () =>
  readdirSync(db)
    .map((f) => {
      const s = statSync(db + "/" + f);
      return `${f} ${s.size} ${s.mtime.toLocaleTimeString("pl-PL")}.${s.mtime.getMilliseconds()}`;
    })
    .join(" | ");
