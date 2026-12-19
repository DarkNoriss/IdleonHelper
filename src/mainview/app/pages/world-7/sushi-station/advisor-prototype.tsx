// PROTOTYPE (#219): three structurally different Advisor pages, switchable with
// ?variant=A|B|C (or the arrow keys) on the existing sushi-station page's
// "advisor" tab. No clicking: the manual buttons and settings are stubs, the
// settings live in memory. Lives on a throwaway branch only; never merge into main.
import { useMemo, useState } from "react";
import {
  PrototypeSwitcher,
  usePrototypeVariant,
} from "@/components/prototype-switcher";
import {
  SmBtn,
  TermCheckbox,
  TermInput,
  TermSelect,
} from "@/components/terminal";
import { formatDurationHours } from "@/lib/format-duration";
import { notateNumber } from "@/lib/notateNumber";
import { cn } from "@/lib/utils";
import { useGameData } from "@/providers/game-data-provider";
import {
  type AdvisorModel,
  buildAdvisorModel,
  type Cell,
  demoSushiStation,
  FIRE_NAMES,
  PLATE_NAMES,
  type Source,
} from "./advisor-prototype-model";

const VARIANTS = [
  { key: "A", name: "answer cards" },
  { key: "B", name: "board first" },
  { key: "C", name: "Auto's next steps" },
] as const;

type Settings = {
  pickCookTier: boolean;
  priority: "auto" | "push" | "combo";
  buyUpgrades: boolean;
  reserveHrs: string;
  setFires: boolean;
};

const PRIORITY_OPTIONS = [
  { value: "auto", label: "Auto (Progress)" },
  { value: "push", label: "Push tier" },
  { value: "combo", label: "Combo record" },
];

const NO_CLICK = "prototype: the Advisor clicks nothing yet";

const SourceChip = ({ source }: { source: Source }) => (
  <span
    className={cn(
      "rounded-sm border px-1 text-[8.5px] tracking-[0.5px] uppercase",
      source === "save"
        ? "border-border-soft text-text-dim"
        : "border-warn text-warn"
    )}
    title={
      source === "save"
        ? "computed from the Save alone"
        : "needs a Board read of the Game window to be current"
    }
  >
    {source === "save" ? "save" : "board read"}
  </span>
);

const cookLine = (m: AdvisorModel) =>
  `Tier ${m.cookTier + 1}${m.cookTier < m.maxCookTier ? ` (max Tier ${m.maxCookTier + 1}, but its cost does not fit under the fuel cap)` : ""}`;

const cookWhy = (m: AdvisorModel) =>
  `the highest Tier whose cost (${notateNumber(m.cookCost)} fuel) fits under the cap of ${notateNumber(m.fuelCap)}. A lower Tier is never cooked: waiting below the cap wastes nothing.`;

const nextCookText = (m: AdvisorModel) =>
  m.nextCookInHrs === 0
    ? "now"
    : Number.isFinite(m.nextCookInHrs)
      ? `in ${formatDurationHours(m.nextCookInHrs)}`
      : "when a Slot frees";

const upgradeText = (m: AdvisorModel) =>
  m.nextUpgrade
    ? `${m.nextUpgrade.name} → Lv ${m.nextUpgrade.toLevel}`
    : "nothing to buy";

const upgradeWhen = (m: AdvisorModel, reserveHrs: number) => {
  const u = m.nextUpgrade;
  if (!u) {
    return "";
  }
  const reserve = reserveHrs * m.bucksPerHr;
  const short = u.cost + reserve - m.bucks;
  return short <= 0
    ? `${notateNumber(u.cost)} bucks, affordable now`
    : `${notateNumber(u.cost)} bucks, in ${formatDurationHours(short / m.bucksPerHr)}`;
};

// ---------------------------------------------------------------------------
// shared bits: settings form and manual buttons (each variant lays them out)
// ---------------------------------------------------------------------------

const SettingsFields = ({
  s,
  set,
  dense,
}: {
  s: Settings;
  set: (p: Partial<Settings>) => void;
  dense?: boolean;
}) => (
  <div className={cn("flex flex-col", dense ? "gap-1.5" : "gap-2.5")}>
    <TermCheckbox
      checked={s.pickCookTier}
      label="Let the script pick the Cook tier"
      onChange={(v) => set({ pickCookTier: v })}
    />
    <TermCheckbox
      checked={s.buyUpgrades}
      label="Let Auto buy upgrades"
      onChange={(v) => set({ buyUpgrades: v })}
    />
    <TermCheckbox
      checked={s.setFires}
      label="Let Auto set Fires"
      onChange={(v) => set({ setFires: v })}
    />
    <div className="flex items-center gap-2 font-mono text-[11px]">
      <span className="w-[110px] text-text-dim">priority</span>
      <div className="w-[160px]">
        <TermSelect
          onChange={(v) => set({ priority: v as Settings["priority"] })}
          options={PRIORITY_OPTIONS}
          value={s.priority}
        />
      </div>
    </div>
    <div className="flex items-center gap-2 font-mono text-[11px]">
      <span className="w-[110px] text-text-dim">bucks reserve</span>
      <div className="w-[70px]">
        <TermInput
          disabled={!s.buyUpgrades}
          onChange={(v) => set({ reserveHrs: v })}
          value={s.reserveHrs}
        />
      </div>
      <span className="text-text-muted">hours of income</span>
    </div>
  </div>
);

const ManualButtons = () => (
  <div className="flex flex-wrap gap-1.5">
    {["sort", "merge", "wind"].map((b) => (
      <SmBtn disabled key={b} title={NO_CLICK}>
        {b}
      </SmBtn>
    ))}
  </div>
);

const Strip = ({ m }: { m: AdvisorModel }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-text-dim">
    <span>
      bucks <b className="text-amber">{notateNumber(m.bucks)}</b> (+
      {notateNumber(m.bucksPerHr)}/h)
    </span>
    <span>
      fuel <b className="text-foreground">{notateNumber(m.fuel)}</b> /{" "}
      {notateNumber(m.fuelCap)} (+{notateNumber(m.fuelPerHr)}/h)
    </span>
    <span>
      Slots {m.ownedSlots - m.emptySlots}/{m.ownedSlots}
    </span>
    <span>Progress {notateNumber(m.progress)}</span>
    <span>Research {m.researchLevel}</span>
  </div>
);

// ---------------------------------------------------------------------------
// Variant A: four answer cards, each "what / why / where from"
// ---------------------------------------------------------------------------

const Card = ({
  q,
  a,
  why,
  sources,
  tone,
}: {
  q: string;
  a: string;
  why: string;
  sources: Source[];
  tone?: string;
}) => (
  <div className="flex flex-col gap-1.5 rounded-[5px] border border-border bg-panel p-3">
    <div className="flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.6px] text-text-muted uppercase">
      {q}
      <span className="ml-auto flex gap-1">
        {sources.map((s) => (
          <SourceChip key={s} source={s} />
        ))}
      </span>
    </div>
    <div
      className="font-mono text-[17px] font-medium"
      style={{ color: tone ?? "var(--foreground)" }}
    >
      {a}
    </div>
    <div className="font-mono text-[10.5px] leading-[1.55] text-text-dim">
      <span className="text-amber">{"// "}</span>
      {why}
    </div>
  </div>
);

const VariantA = ({
  m,
  s,
  set,
}: {
  m: AdvisorModel;
  s: Settings;
  set: (p: Partial<Settings>) => void;
}) => (
  <div className="flex flex-col gap-3">
    <Strip m={m} />
    <div className="grid grid-cols-2 gap-2.5">
      <Card
        a={
          m.bottleneck === "none"
            ? "nothing — Cook now"
            : m.bottleneck === "fuel"
              ? `fuel (next Cook ${nextCookText(m)})`
              : "Slots"
        }
        q="what limits you now"
        sources={["save", "board"]}
        tone="var(--warn)"
        why={m.bottleneckWhy}
      />
      <Card
        a={cookLine(m)}
        q="best Cook tier"
        sources={["save"]}
        why={cookWhy(m)}
      />
      <Card
        a={
          m.parkedMoves === 0
            ? "parked"
            : `${m.parkedMoves} Slots to rearrange (+${m.parkedGainPct.toFixed(1)}% bucks)`
        }
        q="best Parked layout"
        sources={["save", "board"]}
        why={m.parkedWhy}
      />
      <Card
        a={upgradeText(m)}
        q="next upgrade"
        sources={["save"]}
        tone={m.nextUpgrade?.mustHave ? "var(--primary)" : undefined}
        why={`${upgradeWhen(m, Number(s.reserveHrs) || 0)}. ${m.nextUpgrade?.why ?? ""}`}
      />
    </div>
    <div className="grid grid-cols-[1fr_auto] gap-2.5">
      <div className="rounded-[5px] border border-border bg-panel p-3">
        <div className="mb-2 font-mono text-[9.5px] tracking-[0.6px] text-text-muted uppercase">
          Auto settings
        </div>
        <SettingsFields s={s} set={set} />
      </div>
      <div className="flex flex-col gap-2 rounded-[5px] border border-border bg-panel p-3">
        <div className="font-mono text-[9.5px] tracking-[0.6px] text-text-muted uppercase">
          manual
        </div>
        <ManualButtons />
        <MustHaveList m={m} />
      </div>
    </div>
  </div>
);

const MustHaveList = ({ m }: { m: AdvisorModel }) => (
  <div className="flex flex-col gap-0.5 font-mono text-[10px]">
    {m.mustHaves.map((h) => (
      <span
        className={cn(
          h.owned
            ? "text-success"
            : h.unlocked
              ? "text-warn"
              : "text-text-muted"
        )}
        key={h.name}
      >
        {h.owned ? "✓" : h.unlocked ? "○" : "🔒"} {h.name}
      </span>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// Variant B: the Board is the page; answers annotate it in a right rail
// ---------------------------------------------------------------------------

const FIRE_COLOR = ["#e07a3a", "#6fcf6a", "#5aa7e8", "#e87ac8", "#a87ae8"];
const PLATE_BORDER = ["var(--border)", "#e05a5a", "#5ab4e0", "#e8dcb0"];

const MiniBoard = ({
  cells,
  highlight,
}: {
  cells: Cell[];
  highlight?: Cell[];
}) => (
  <div className="inline-block rounded-[5px] border border-border bg-panel p-2">
    <div className="grid grid-cols-15 gap-[3px]">
      {Array.from({ length: 15 }, (_, col) => {
        const f = cells[col]?.fire ?? -1;
        return (
          <div
            className="h-[6px] rounded-sm"
            key={`f${col}`}
            style={{ background: f >= 0 ? FIRE_COLOR[f] : "transparent" }}
            title={f >= 0 ? FIRE_NAMES[f] : "no Fire"}
          />
        );
      })}
      {cells.map((c) => {
        const changed =
          highlight && highlight[c.pos] && highlight[c.pos]?.tier !== c.tier;
        return (
          <div
            className={cn(
              "flex h-[30px] w-[30px] items-center justify-center rounded-[3px] border font-mono text-[10px]",
              c.plate < 0 ? "border-transparent bg-black/40" : "bg-surface",
              changed && "outline outline-1 outline-primary"
            )}
            key={c.pos}
            style={{
              borderColor: c.plate >= 0 ? PLATE_BORDER[c.plate] : undefined,
            }}
            title={
              c.plate < 0
                ? "locked position"
                : `${PLATE_NAMES[c.plate]} Plate, x${c.mult.toFixed(2)} bucks`
            }
          >
            {c.tier >= 0 ? c.tier + 1 : ""}
          </div>
        );
      })}
    </div>
  </div>
);

const RailRow = ({
  label,
  value,
  why,
  sources,
}: {
  label: string;
  value: string;
  why: string;
  sources: Source[];
}) => (
  <div className="border-b border-border-soft py-2 font-mono last:border-b-0">
    <div className="flex items-center gap-1.5 text-[9px] tracking-[0.6px] text-text-muted uppercase">
      {label}
      <span className="ml-auto flex gap-1">
        {sources.map((s) => (
          <SourceChip key={s} source={s} />
        ))}
      </span>
    </div>
    <div className="text-[12px] text-foreground">{value}</div>
    <div className="text-[10px] leading-[1.5] text-text-dim">{why}</div>
  </div>
);

const VariantB = ({
  m,
  s,
  set,
}: {
  m: AdvisorModel;
  s: Settings;
  set: (p: Partial<Settings>) => void;
}) => {
  const [show, setShow] = useState<"now" | "parked">("now");
  return (
    <div className="flex gap-3">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 font-mono text-[10.5px]">
          <SmBtn onClick={() => setShow("now")} primary={show === "now"}>
            board now
          </SmBtn>
          <SmBtn onClick={() => setShow("parked")} primary={show === "parked"}>
            parked layout ({m.parkedMoves} changes)
          </SmBtn>
          <span className="text-text-muted">from the Save</span>
          <span className="ml-auto">
            <ManualButtons />
          </span>
        </div>
        <MiniBoard
          cells={show === "now" ? m.board : m.parked}
          highlight={show === "parked" ? m.board : undefined}
        />
        <div className="flex gap-3 font-mono text-[9.5px] text-text-muted">
          <span>top bar: Fire per column</span>
          <span style={{ color: PLATE_BORDER[1] }}>■ Hot</span>
          <span style={{ color: PLATE_BORDER[2] }}>■ Cold</span>
          <span style={{ color: PLATE_BORDER[3] }}>■ Milktoast</span>
          <span className="text-primary">□ moves when parked</span>
        </div>
        <details className="rounded-[5px] border border-border bg-panel px-3 py-2">
          <summary className="cursor-pointer font-mono text-[10.5px] text-text-dim">
            Auto settings
          </summary>
          <div className="pt-2">
            <SettingsFields dense s={s} set={set} />
          </div>
        </details>
      </div>
      <div className="w-[270px] shrink-0 rounded-[5px] border border-border bg-panel px-3 py-1">
        <RailRow
          label="bottleneck"
          sources={["save", "board"]}
          value={m.bottleneck === "none" ? "none" : m.bottleneck}
          why={m.bottleneckWhy}
        />
        <RailRow
          label="cook tier"
          sources={["save"]}
          value={`${cookLine(m)}, next ${nextCookText(m)}`}
          why={cookWhy(m)}
        />
        <RailRow
          label="parked layout"
          sources={["save", "board"]}
          value={`+${m.parkedGainPct.toFixed(1)}% bucks`}
          why={m.parkedWhy}
        />
        <RailRow
          label="next upgrade"
          sources={["save"]}
          value={upgradeText(m)}
          why={`${upgradeWhen(m, Number(s.reserveHrs) || 0)}. ${m.nextUpgrade?.why ?? ""}`}
        />
        <div className="py-2">
          <MustHaveList m={m} />
        </div>
        <div className="border-t border-border-soft py-2 font-mono text-[10px] text-text-dim">
          <Strip m={m} />
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Variant C: what Auto would do next, in order, as its log would say it
// ---------------------------------------------------------------------------

const VariantC = ({
  m,
  s,
  set,
}: {
  m: AdvisorModel;
  s: Settings;
  set: (p: Partial<Settings>) => void;
}) => {
  const reserve = Number(s.reserveHrs) || 0;
  const steps = useMemo(() => {
    const out: { do: string; why: string; sources: Source[]; off?: boolean }[] =
      [];
    if (m.nextUpgrade) {
      out.push({
        do: `buy ${upgradeText(m)}`,
        why: `${upgradeWhen(m, reserve)}. ${m.nextUpgrade.why}`,
        sources: ["save"],
        off: !s.buyUpgrades,
      });
    }
    out.push({
      do:
        m.bottleneck === "slots"
          ? "Merge to free a Slot"
          : m.bottleneck === "fuel"
            ? `wait ${formatDurationHours(m.nextCookInHrs)} for fuel, then Cook ${cookLine(m)}`
            : `Cook ${cookLine(m)} into ${m.emptySlots} empty Slots`,
      why: `${m.bottleneckWhy} ${cookWhy(m)}`,
      sources: ["save", "board"],
      off: !s.pickCookTier && m.bottleneck !== "slots",
    });
    out.push({
      do:
        s.priority === "combo"
          ? "build a record Combo"
          : "Burst: Merge and Wind chains",
      why:
        s.priority === "push"
          ? "Push tier: the highest Tier first, Progress second."
          : s.priority === "combo"
            ? "Combo record: beat the best Combo first (strategy still open on the map)."
            : "Auto: the Merges that gain the most Progress per hour.",
      sources: ["board"],
    });
    out.push({
      do: `park: ${m.parkedMoves} Slots change`,
      why: m.parkedWhy,
      sources: ["save", "board"],
    });
    out.push({
      do: `sleep until ${nextCookText(m)}`,
      why: "the next useful action is the next Cook.",
      sources: ["save"],
    });
    return out;
  }, [m, s, reserve]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 rounded-[5px] border border-border bg-panel px-3 py-2">
        <span className="font-mono text-[10.5px] text-text-muted">manual:</span>
        <ManualButtons />
        <span className="ml-auto">
          <Strip m={m} />
        </span>
      </div>
      <div className="rounded-[5px] border border-border bg-panel">
        <div className="border-b border-border-soft px-3 py-1.5 font-mono text-[10.5px] text-foreground">
          <span className="text-primary"># </span>what Auto would do next
        </div>
        <ol className="flex flex-col">
          {steps.map((st, i) => (
            <li
              className={cn(
                "flex gap-3 border-b border-border-soft px-3 py-2 font-mono last:border-b-0",
                st.off && "opacity-45"
              )}
              key={st.do}
            >
              <span className="w-4 text-[12px] text-text-muted">{i + 1}</span>
              <div className="flex-1">
                <div className="flex items-center gap-2 text-[12px] text-foreground">
                  {st.do}
                  {st.off && (
                    <span className="text-[9px] text-text-muted">
                      (off in settings: you do this)
                    </span>
                  )}
                  <span className="ml-auto flex gap-1">
                    {st.sources.map((x) => (
                      <SourceChip key={x} source={x} />
                    ))}
                  </span>
                </div>
                <div className="text-[10.5px] leading-[1.5] text-text-dim">
                  because {st.why}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="rounded-[5px] border border-border bg-panel px-3 py-2 font-mono text-[11px]">
        <div className="mb-1.5 text-text-muted">
          settings that change the plan above
        </div>
        <SettingsFields dense s={s} set={set} />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------

export const AdvisorPrototype = () => {
  const { sushiStation } = useGameData();
  const [variant, setVariant] = usePrototypeVariant(VARIANTS.map((v) => v.key));
  const [s, setS] = useState<Settings>({
    pickCookTier: true,
    priority: "auto",
    buyUpgrades: true,
    reserveHrs: "0",
    setFires: true,
  });
  const set = (p: Partial<Settings>) => setS((prev) => ({ ...prev, ...p }));
  const m = useMemo(
    () =>
      sushiStation
        ? buildAdvisorModel(sushiStation, false)
        : buildAdvisorModel(demoSushiStation(), true),
    [sushiStation]
  );

  return (
    <div className="pb-16">
      <div className="mb-2 rounded-[4px] border border-dashed border-warn px-2.5 py-1 font-mono text-[10px] text-warn">
        PROTOTYPE #219 · variant {variant} · numbers are stand-ins until the
        rules module and planner exist
        {m.isDemo && " · demo data: no Save loaded"}
      </div>
      {variant === "A" && <VariantA m={m} s={s} set={set} />}
      {variant === "B" && <VariantB m={m} s={s} set={set} />}
      {variant === "C" && <VariantC m={m} s={s} set={set} />}
      <PrototypeSwitcher
        current={variant}
        onChange={setVariant}
        variants={VARIANTS}
      />
    </div>
  );
};
