// PROTOTYPE (#547): one HTML file from the vite build. bun one-file.ts <dist dir> <out.html>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const [dir, out] = process.argv.slice(2) as [string, string];
const files = readdirSync(`${dir}/assets`),
  read = (end: string) =>
    readFileSync(`${dir}/assets/${files.find((f) => f.endsWith(end))}`, "utf8");
const css = read(".css").replace(
  /url\((["']?)[^)"']*\/([^/)"']+-latin-wght-normal[^)"']+\.woff2)\1\)/g,
  (_, _q, f) =>
    `url(data:font/woff2;base64,${readFileSync(`${dir}/assets/${f}`).toString("base64")})`
);
writeFileSync(
  out,
  `<!DOCTYPE html>
<html lang="en" class="dark"><head><meta charset="UTF-8"><title>Minehead page prototype</title><meta name="claude:search" content="A clickable prototype of a game helper's Minehead page in three layouts: one row per job, the fight, and the ladder of Opponents, plus the dashboard tile. The bar at the bottom changes the layout and the situation. Dark terminal look."><meta name="viewport" content="width=device-width"><style>${css}</style></head><body><div id="root"></div><script type="module">${read(".js").replaceAll("</script", "<\\/script")}</script></body></html>`
);
