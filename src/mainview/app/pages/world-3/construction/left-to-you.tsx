// What only the player can do for Construction; nothing when there is nothing.
import type { ConstructionGlance } from "./glance";
import { leftToYou } from "./jobs-words";

export const LeftToYou = ({ glance }: { glance: ConstructionGlance }) => {
  const items = leftToYou(glance);
  return items.length === 0 ? null : (
    <section
      className="rounded-[5px] border border-border bg-panel px-3 py-2 font-mono text-[10.5px] leading-[1.5] text-text-dim"
      data-left-to-you=""
    >
      <h2 className="text-[12px] text-foreground">Left to you</h2>
      <ul>
        {items.map(({ key, text, title }) => (
          <li data-left={key} key={key}>
            <span className="text-foreground">{title}:</span> {text}.
          </li>
        ))}
      </ul>
    </section>
  );
};
