// read-only; prints places and times, never names
import { unserialize } from "./haxe";
import { localStorageString, readAll, versions } from "./leveldb";
const es = versions(readAll(process.argv[2]!).entries, "mySave");
for (const e of es) {
  if (!e.value) { console.log(e.file, "deleted"); continue; }
  const a = unserialize(localStorageString(e.value)) as any;
  const names: string[] = a.GetPlayersUsernames ?? [];
  const me = a.UserInfo?.[0];
  const db = a.PlayerDATABASE?.h ?? {};
  const iso = (s: number) => new Date(s * 1000).toISOString();
  console.log(e.file, "seq", String(e.seq), "timer", a.CloudsaveTimer, "heartbeat", iso(a.MinimizeTime));
  console.log("  names", names.length, "distinct", new Set(names).size, "UserInfo[0] at", names.indexOf(me), "OptionsList[14],[15]", a.OptionsList?.[14], a.OptionsList?.[15], "swap", a.FamilyValuesMap?.h?.SwapPlayerStatus, "TimeAway.Player", iso(a.TimeAway.h.Player), "Global", iso(a.TimeAway.h.GlobalTime), "CD", JSON.stringify(a.CloudSaveCD), "map", a.CurrentMap);
  console.log("  db keys in names", Object.keys(db).map((n) => names.indexOf(n)).join(","), "| away", names.map((n, i) => i + ":" + (db[n] ? iso(db[n].h.PlayerAwayTime) : "-")).join(" "));
}
