import { Alert } from "@/components/terminal/alert";
import type { ResearchGlance } from "./glance";
import { bonusName, count } from "./words";

type Note = { tone: "warn" | "info"; text: string };

/** What the player should know, each only when it applies. */
const notesOf = (glance: ResearchGlance): Note[] => {
  const { level, countedAsZero, hourItemsInChest } = glance;
  const notes: Note[] = [];
  if (level === null) {
    notes.push({
      tone: "warn",
      text: "The Save does not say the Research level, so what is open is not known",
    });
  } else if (level < 1) {
    notes.push({
      tone: "warn",
      text: "The Research level is 0: no Observation is open, so there is nothing to roll for and no place for a Lens",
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
      text: `${count(countedAsZero.length, "bonus", "bonuses")} counted as 0, not read from the Save yet, so what depends on them may be higher than shown: ${countedAsZero.map(bonusName).join(", ")}`,
    });
  }
  if (hourItemsInChest === null) {
    notes.push({
      tone: "info",
      text: "The chest is not in the Save: items with hours of Research (Quest115) counted as 0",
    });
  } else if (hourItemsInChest > 0) {
    notes.push({
      tone: "info",
      text: `${count(hourItemsInChest, "item")} in the chest (Quest115) with 2 hours of Research each. The app never uses one: they are worth more once the EXP per hour has grown`,
    });
  }
  return notes;
};

export const Notes = ({ glance }: { glance: ResearchGlance }) =>
  notesOf(glance).map(({ tone, text }) => (
    <Alert className="mb-0" key={text} tone={tone}>
      {text}
    </Alert>
  ));
