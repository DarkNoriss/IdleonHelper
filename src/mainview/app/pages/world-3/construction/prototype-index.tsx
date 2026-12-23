// PROTOTYPE (#478), throwaway. Three variants of the Construction page on the real Save, switchable via
// `?variant=` and `?situation=`. Nothing here runs a Script. `bun run prototype:construction` opens it.
import { useEffect, useState } from "react";
import { PageHead } from "@/components/terminal/page-head";
import type { Goal, Switches } from "./prototype-parts";
import { VariantA } from "./prototype-variant-a";
import { VariantB } from "./prototype-variant-b";
import { VariantC } from "./prototype-variant-c";
import { SITUATIONS } from "./prototype-view";

const VARIANTS = [
  { key: "A", name: "the desk: the board is the page", View: VariantA },
  { key: "B", name: "one row per job, like Research", View: VariantB },
  { key: "C", name: "the run sheet: done, now, later", View: VariantC },
];
const param = (name: string) =>
  new URLSearchParams(window.location.search).get(name);

const ConstructionPrototype = () => {
  const [v, setV] = useState(() =>
    Math.max(
      0,
      VARIANTS.findIndex((x) => x.key === param("variant"))
    )
  );
  const [k, setK] = useState(() =>
    Math.max(
      0,
      SITUATIONS.findIndex((x) => x.key === param("situation"))
    )
  );
  const [switches, setSwitches] = useState<Switches>({
    buildings: true,
    flags: true,
    trash: true,
    board: true,
    collect: true,
  });
  const [goal, setGoal] = useState<Goal>("Auto");
  const [ran, setRan] = useState<string | null>(null);
  const { View, key, name } = VARIANTS[v]!;
  const s = SITUATIONS[k]!;
  useEffect(() => {
    try {
      window.history.replaceState(
        null,
        "",
        `?variant=${key}&situation=${s.key}`
      );
    } catch {
      // a sandboxed page keeps its address
    }
  }, [key, s.key]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) {
        return;
      }
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      setV((x) => (x + d + VARIANTS.length) % VARIANTS.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const step = (d: number) => setV((v + d + VARIANTS.length) % VARIANTS.length);
  return (
    <div className="pb-20">
      <PageHead path="world-3 / construction" title="construction" />
      <View
        goal={goal}
        key={key + s.key}
        onGoal={setGoal}
        onSwitch={(job, on) => setSwitches({ ...switches, [job]: on })}
        run={(what) => setRan(`would run: ${what}`)}
        s={s}
        switches={switches}
      />
      <div className="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-black bg-white px-3 py-1.5 font-mono text-[11px] whitespace-nowrap text-black shadow-xl">
        <button aria-label="previous" onClick={() => step(-1)} type="button">
          ◀
        </button>
        <b>
          {key} ({name})
        </b>
        <button aria-label="next" onClick={() => step(1)} type="button">
          ▶
        </button>
        <select
          aria-label="situation"
          className="rounded border border-black/40 bg-white px-1"
          onChange={(e) => {
            setK(Number(e.target.value));
            setRan(null);
          }}
          value={k}
        >
          {SITUATIONS.map((x, i) => (
            <option key={x.key} value={i}>
              {x.label}
            </option>
          ))}
        </select>
        {s.made && <span className="text-black/50">{s.made}</span>}
        {ran && <span className="text-[#a33]">{ran}</span>}
      </div>
    </div>
  );
};

export default ConstructionPrototype;
