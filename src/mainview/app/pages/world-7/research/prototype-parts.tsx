// PROTOTYPE (#373), throwaway: small parts shared by the variants. Buttons only say what they would run.
import { cn } from "@/lib/utils";
import {
  type JobKey,
  mil,
  type Note,
  pct,
  type Situation,
} from "./prototype-view";

export type Switches = Record<JobKey, boolean>;
export type VariantProps = {
  s: Situation;
  switches: Switches;
  onSwitch: (key: JobKey, on: boolean) => void;
  run: (what: string) => void;
};

export const Btn = ({
  label,
  onClick,
  blocked,
  main,
}: {
  label: string;
  onClick: () => void;
  blocked?: string | null;
  main?: boolean;
}) => (
  <button
    className={cn(
      "rounded-[3px] border px-2.5 py-[5px] font-mono text-[10.5px] leading-none font-semibold whitespace-nowrap",
      blocked
        ? "border-border bg-surface text-text-muted opacity-60"
        : main
          ? "border-transparent bg-primary text-primary-ink hover:bg-primary-hover"
          : "border-border bg-surface text-foreground hover:bg-surface-hi"
    )}
    disabled={Boolean(blocked)}
    onClick={onClick}
    title={blocked ?? undefined}
    type="button"
  >
    ▶ {label}
  </button>
);

export const AutoBtn = ({ s, run }: Pick<VariantProps, "s" | "run">) => (
  <Btn
    label={s.auto === "off" ? "start Research Auto" : "stop Research Auto"}
    main
    onClick={() => run(s.auto === "off" ? "auto" : "stop")}
  />
);

export const Notes = ({ notes }: { notes: Note[] }) =>
  notes.length === 0 ? null : (
    <ul className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5]">
      {notes.map((n) => (
        <li
          className={cn(
            "border-l-2 pl-2",
            n.tone === "warn"
              ? "border-warn text-warn"
              : "border-info text-text-dim"
          )}
          key={n.text}
        >
          {n.text}
        </li>
      ))}
    </ul>
  );

export const Rate = ({ s }: { s: Situation }) => (
  <span className="font-mono text-[11px] text-text-dim">
    <b className="text-[15px] text-amber">
      {s.rate === null ? "rate not measured" : `${mil(s.rate)} EXP/h`}
    </b>
    {s.investing && s.rate !== null && (
      <span className="text-warn">
        {" "}
        {pct(s.rate / s.investing.from - 1, 0)} on purpose
      </span>
    )}{" "}
    {s.measured}
  </span>
);

export const Investing = ({ s }: { s: Situation }) =>
  s.investing === null ? null : (
    <div className="font-mono text-[11px] leading-[1.55] text-text-dim">
      <b className="text-foreground">Day {s.investing.day} of investing.</b> The
      Monocles raise cheap Insight levels first, so EXP per hour is lower on
      purpose. By the plan it is back at {mil(s.investing.from)} about day{" "}
      {s.investing.back}, and ahead in total about day {s.investing.ahead}.
      Stopping before that costs EXP.
    </div>
  );
