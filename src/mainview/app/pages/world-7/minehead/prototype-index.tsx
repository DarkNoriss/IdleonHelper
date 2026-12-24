// PROTOTYPE (#547), throwaway. Three layouts of the Minehead page and the dashboard, by `?variant=` and `?situation=`.
// Nothing here runs a Script. `bun run prototype:minehead` opens it.
import { useEffect, useState } from "react";
import { PageHead } from "@/components/terminal/page-head";
import { Dashboard, VariantA, VariantB, VariantC } from "./prototype-variants";
import { SITUATIONS } from "./prototype-view";

const VARIANTS = [["A", "one row per job, like Research"], ["B", "the fight: the Opponent first"], ["C", "the ladder of Opponents"], ["dashboard", "the daily block"]] as const;
const param = (n: string) => new URLSearchParams(window.location.search).get(n);
const MineheadPrototype = () => {
  const [v, setV] = useState(() => Math.max(0, VARIANTS.findIndex(([k]) => k === param("variant"))));
  const [k, setK] = useState(() => Math.max(0, SITUATIONS.findIndex((x) => x.key === param("situation"))));
  const [switches, setSwitches] = useState({ buy: true, play: true }), [ran, setRan] = useState<string | null>(null), [shortage, setShortage] = useState(param("shortage") === "1");
  const [key, name] = VARIANTS[v]!, s = SITUATIONS[k]!, step = (d: number) => setV((x) => (x + d + VARIANTS.length) % VARIANTS.length);
  useEffect(() => { try { window.history.replaceState(null, "", `?variant=${key}&situation=${s.key}`); } catch { /* a sandboxed page keeps its address */ } }, [key, s.key]);
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return; if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, []);
  const props = { s, switches, onSwitch: (j: "buy" | "play") => setSwitches({ ...switches, [j]: !switches[j] }), run: (what: string) => setRan(`would run: ${what}`) };
  const View = key === "B" ? VariantB : key === "C" ? VariantC : VariantA;
  return (
    <div className="pb-24">
      {key === "dashboard" ? <Dashboard go={() => setV(0)} s={s} shortage={shortage} /> : <><PageHead path="world-7 / minehead" title="minehead" /><View {...props} key={key + s.key} /></>}
      <div className="fixed bottom-3 left-1/2 z-50 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border-2 border-black bg-white px-3 py-1.5 font-mono text-[11px] text-black shadow-xl">
        <button aria-label="previous" onClick={() => step(-1)} type="button">◀</button><b>{key} ({name})</b><button aria-label="next" onClick={() => step(1)} type="button">▶</button>
        <select aria-label="situation" className="rounded border border-black/40 bg-white px-1" onChange={(e) => { setK(Number(e.target.value)); setRan(null); }} value={k}>{SITUATIONS.map((x, i) => <option key={x.key} value={i}>{x.label}</option>)}</select>
        {key === "dashboard" && <label><input checked={shortage} onChange={(e) => setShortage(e.target.checked)} type="checkbox" /> with what is short</label>}
        {s.made && <span className="text-black/50">{s.made}</span>}{ran && <span className="text-[#a33]">{ran}</span>}
      </div>
    </div>
  );
};
export default MineheadPrototype;
