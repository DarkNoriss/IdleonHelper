// PROTOTYPE (#648), throwaway. Three layouts of the Alchemy page, by `?variant=` and `?situation=`.
// Nothing here runs a Script or reads the app. `bun run prototype:alchemy` opens it.
import { useEffect, useMemo, useState } from "react";
import { PageHead } from "@/components/terminal/page-head";
import { plan, SETTINGS } from "./prototype-model";
import { VariantA, VariantB, VariantC } from "./prototype-variants";
import { type JobKey, JOBS, say, SITUATIONS } from "./prototype-view";

const VARIANTS = [["A", "one row per job, like Research"], ["B", "the Bubble order is the page"], ["C", "the four cauldrons as a map"]] as const;
const param = (n: string) => new URLSearchParams(window.location.search).get(n);
const AlchemyPrototype = () => {
  const [v, setV] = useState(() => Math.max(0, VARIANTS.findIndex(([k]) => k === param("variant")))), [k, setK] = useState(() => Math.max(0, SITUATIONS.findIndex((x) => x.key === param("situation"))));
  const [on, setOn] = useState(() => Object.fromEntries(JOBS.map(({ key }) => [key, key !== "prisma"])) as Record<JobKey, boolean>), [set, setSet] = useState(SETTINGS), [ran, setRan] = useState<string | null>(null);
  const [key, name] = VARIANTS[v]!, x = SITUATIONS[k]!, step = (d: number) => setV((o) => (o + d + VARIANTS.length) % VARIANTS.length);
  // The real page asks a worker for this (ADR 0014); here it is milliseconds on made-up numbers.
  const p = useMemo(() => plan(x.a, set), [x, set]), says = useMemo(() => say(x, p, set), [x, p, set]);
  useEffect(() => { try { window.history.replaceState(null, "", `?variant=${key}&situation=${x.key}`); } catch { /* a sandboxed page keeps its address */ } }, [key, x.key]);
  useEffect(() => { const go = (e: KeyboardEvent) => { if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return; if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }; window.addEventListener("keydown", go); return () => window.removeEventListener("keydown", go); }, []);
  const View = key === "B" ? VariantB : key === "C" ? VariantC : VariantA;
  return (
    <div className="pb-24">
      <PageHead path="world-2 / alchemy" title="alchemy" />
      <View key={key + x.key} on={on} onSet={setSet} onSwitch={(j) => setOn({ ...on, [j]: !on[j] })} p={p} run={(w) => setRan(`would run: ${w}`)} says={says} set={set} x={x} />
      <div className="fixed bottom-3 left-1/2 z-50 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border-2 border-black bg-white px-3 py-1.5 font-mono text-[11px] text-black shadow-xl">
        <button aria-label="previous" onClick={() => step(-1)} type="button">◀</button><b>{key} ({name})</b><button aria-label="next" onClick={() => step(1)} type="button">▶</button>
        <select aria-label="situation" className="rounded border border-black/40 bg-white px-1" onChange={(e) => { setK(Number(e.target.value)); setRan(null); }} value={k}>{SITUATIONS.map((o, i) => <option key={o.key} value={i}>{o.label}</option>)}</select>
        {x.made && <span className="text-black/50">{x.made}</span>}{ran && <span className="max-w-[420px] truncate text-[#a33]">{ran}</span>}
      </div>
    </div>
  );
};
export default AlchemyPrototype;
