// PROTOTYPE: floating variant switcher for throwaway UI prototypes (?variant=).
// Lives on a throwaway branch only; never merge into main.
import { useEffect, useState } from "react";

const readVariant = (variants: readonly string[]): string => {
  const v = new URLSearchParams(window.location.search).get("variant");
  return v && variants.includes(v) ? v : (variants[0] as string);
};

const writeVariant = (v: string) => {
  const url = new URL(window.location.href);
  url.searchParams.set("variant", v);
  window.history.replaceState(null, "", url);
};

export const usePrototypeVariant = (variants: readonly string[]) => {
  const [variant, setVariant] = useState(() => readVariant(variants));
  const go = (v: string) => {
    writeVariant(v);
    setVariant(v);
  };
  return [variant, go] as const;
};

type Props = {
  variants: readonly { key: string; name: string }[];
  current: string;
  onChange: (key: string) => void;
};

export const PrototypeSwitcher = ({ variants, current, onChange }: Props) => {
  const idx = Math.max(
    0,
    variants.findIndex((v) => v.key === current)
  );
  const step = (d: number) => {
    const next = variants[(idx + d + variants.length) % variants.length];
    if (next) {
      onChange(next.key);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        step(-1);
      } else if (e.key === "ArrowRight") {
        step(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) {
    return null;
  }
  const cur = variants[idx];
  return (
    <div className="fixed bottom-14 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border-2 border-white bg-black px-4 py-1.5 font-mono text-[12px] text-white shadow-[0_4px_20px_rgba(0,0,0,0.6)]">
      <button
        className="cursor-pointer px-1"
        onClick={() => step(-1)}
        type="button"
      >
        ◀
      </button>
      <span>
        prototype {cur?.key} ({cur?.name})
      </span>
      <button
        className="cursor-pointer px-1"
        onClick={() => step(1)}
        type="button"
      >
        ▶
      </button>
    </div>
  );
};
