// Small pieces the rows of the Alchemy page share.
import { type ReactNode, useState } from "react";
import { SmBtn } from "@/components/terminal/sm-btn";
import { TermInput } from "@/components/terminal/term-input";
import { TermSelect } from "@/components/terminal/term-select";
import { bubbleLabel } from "@/shared/alchemy/bubble-labels";
import type { Bubble } from "@/shared/alchemy/bubbles";
import { moved } from "@/shared/alchemy/settings";
import { typedNumber } from "./words";

export const Heading = ({
  children,
  note,
}: {
  children: ReactNode;
  note?: string;
}) => (
  <div className="mb-1">
    <div className="text-[11px] text-foreground">{children}</div>
    {note && (
      <div className="text-[10px] leading-[1.5] text-text-muted">{note}</div>
    )}
  </div>
);

export const Table = ({
  heads,
  children,
}: {
  heads: readonly string[];
  children: ReactNode;
}) => (
  <div className="overflow-x-auto rounded-[4px] border border-border-soft bg-panel">
    <table className="w-full font-mono text-[10.5px]">
      <thead className="bg-panel-2">
        <tr>
          {heads.map((head) => (
            <th
              className="px-2 py-1 text-left text-[9.5px] font-medium text-text-muted"
              key={head}
            >
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

export const Row = ({ children }: { children: ReactNode }) => (
  <tr className="border-t border-border-soft align-top text-foreground hover:bg-surface">
    {children}
  </tr>
);

export const Cell = ({
  children,
  span,
}: {
  children?: ReactNode;
  span?: number;
}) => (
  <td className="px-2 py-1" colSpan={span}>
    {children}
  </td>
);

/** The buttons that move an entry of a list the player sorts, or take it off. */
export const SortButtons = <T,>({
  name,
  list,
  at,
  onChange,
}: {
  name: string;
  list: readonly T[];
  at: number;
  onChange: (next: T[]) => void;
}) => (
  <span className="flex gap-1">
    <SmBtn
      aria-label={`move ${name} up`}
      disabled={at === 0}
      onClick={() => onChange(moved(list, at, -1))}
    >
      ↑
    </SmBtn>
    <SmBtn
      aria-label={`move ${name} down`}
      disabled={at === list.length - 1}
      onClick={() => onChange(moved(list, at, 1))}
    >
      ↓
    </SmBtn>
    <SmBtn
      aria-label={`take ${name} off the list`}
      onClick={() => onChange(list.filter((_, i) => i !== at))}
    >
      ×
    </SmBtn>
  </span>
);

/** Picks one Bubble; "" is none. */
export const BubbleSelect = ({
  label,
  bubbles,
  value,
  onChange,
}: {
  label: string;
  bubbles: readonly Bubble[];
  value: string;
  onChange: (value: string) => void;
}) => (
  <TermSelect
    aria-label={label}
    onChange={onChange}
    options={[
      { value: "", label: "pick a Bubble" },
      ...bubbles.map((bubble) => ({
        value: String(bubble.flatIndex),
        label: bubbleLabel(bubble),
      })),
    ]}
    value={value}
  />
);

/** A whole number. It counts when the player leaves the field or presses
 *  Enter; one that is not valid goes back to what it was. */
export const NumberInput = ({
  label,
  value,
  isValid,
  onChange,
}: {
  label: string;
  value: number;
  isValid: (value: number) => boolean;
  onChange: (value: number) => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    setDraft(null);
    const typed = typedNumber(draft ?? "");
    if (typed !== null && typed !== value && isValid(typed)) {
      onChange(typed);
    }
  };
  return (
    <div className="w-[80px] shrink-0">
      <TermInput
        aria-label={label}
        inputMode="numeric"
        onBlur={commit}
        onChange={setDraft}
        onKeyDown={({ key }) => {
          if (key === "Enter") {
            commit();
          }
        }}
        value={draft ?? String(value)}
      />
    </div>
  );
};
