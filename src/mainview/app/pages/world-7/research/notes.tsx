import { cn } from "@/lib/utils";
import type { ResearchGlance } from "./glance";
import { bonusName, count } from "./words";

type Note = { tone: "warn" | "info"; text: string };

/** What the player should know, each only when it applies. */
const notesOf = (glance: ResearchGlance): Note[] => {
  const { level, higher, countedAsZero, hourItemsInChest } = glance;
  const notes: Note[] = [];
  if (level === null) {
    notes.push({
      tone: "warn",
      text: "The Save does not say the active character's Research level, so what is open to it is not known",
    });
  } else if (level < 1) {
    notes.push({
      tone: "warn",
      text: "The active character is at Research level 0: no Observation is open to it, so it can neither roll nor place a Lens",
    });
  }
  if (higher !== null) {
    notes.push({
      tone: "warn",
      text: `Character ${higher.character + 1} has a higher Research level: ${higher.level}, the active one ${level}. The game goes by the active character's level`,
    });
  }
  if (glance.canTurnShapes) {
    notes.push({
      tone: "info",
      text: "This level can turn Grid shapes. The app leaves turning out: it takes each shape at the angle it has",
    });
  }
  if (countedAsZero.length > 0) {
    notes.push({
      tone: "info",
      text: `${count(countedAsZero.length, "bonus", "bonuses")} counted as 0, not read from the Save yet, so there may be more Research Points and Grid shapes than shown: ${countedAsZero.map(bonusName).join(", ")}`,
    });
  }
  if (hourItemsInChest > 0) {
    notes.push({
      tone: "info",
      text: `${count(hourItemsInChest, "item")} in the chest (Quest115) with 2 hours of Research each. The app never uses one: they are worth more once the EXP per hour has grown`,
    });
  }
  return notes;
};

export const Notes = ({ glance }: { glance: ResearchGlance }) => {
  const notes = notesOf(glance);
  return notes.length === 0 ? null : (
    <ul className="flex flex-col gap-1 font-mono text-[11px] leading-[1.5]">
      {notes.map(({ tone, text }) => (
        <li
          className={cn(
            "border-l-2 pl-2",
            tone === "warn"
              ? "border-warn text-warn"
              : "border-info text-text-dim"
          )}
          key={text}
        >
          {text}
        </li>
      ))}
    </ul>
  );
};
