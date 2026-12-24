// What the Buildings row opens to: the Build slots and the Building order.
import { cn } from "@/lib/utils";
import type { ConstructionGlance } from "./glance";
import type { BuildingGlance } from "./jobs-glance";
import {
  buildingName,
  buildingsNotes,
  buildSlotWords,
  waitsFor,
} from "./jobs-words";
import { atLeastText, filledText, whole } from "./words";

const HEAD = ["Building", "level", "filled", "waits for", "price"];

const filled = ({ filled: part, state }: BuildingGlance): string =>
  state === "full"
    ? "full"
    : state === "unpaid"
      ? "built"
      : part === null
        ? "unknown"
        : filledText(part, 1);

export const BuildingsDetail = ({ glance }: { glance: ConstructionGlance }) => {
  const { order, slots } = glance.jobs.buildings;
  return (
    <div className="flex flex-col gap-3 font-mono text-[11px] text-text-dim">
      <div className="grid grid-cols-4 gap-1.5">
        {slots.map((slot) => {
          const words = buildSlotWords(glance, slot);
          const isFull = words.state === "full";
          return (
            <div
              className={cn(
                "rounded-[4px] border bg-panel-2 px-2 py-1.5 text-[10px]",
                isFull
                  ? "border-warn"
                  : slot.trimmed && slot.owned !== false
                    ? "border-amber/60"
                    : "border-border-soft"
              )}
              data-build-slot={slot.slot}
              key={slot.slot}
            >
              <div>
                {slot.slot + 1}{" "}
                <span className={cn(slot.trimmed && "text-amber")}>
                  {words.trimmed}
                </span>
              </div>
              <div className="text-[11px] text-foreground">{words.holds}</div>
              <div className={cn(isFull && "font-bold text-warn")}>
                {words.state}
              </div>
              <div>{words.wanted}</div>
            </div>
          );
        })}
      </div>
      {order.length > 0 && (
        <table className="w-full">
          <caption className="pb-1 text-left text-foreground">
            Building order
          </caption>
          <thead>
            <tr className="text-left text-[10px] text-text-muted">
              {HEAD.map((title) => (
                <th className="font-normal" key={title}>
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.map((one) => {
              const marked = one.state === "full" || one.state === "unpaid";
              return (
                <tr
                  className="border-t border-border-soft align-top"
                  data-building={one.building}
                  data-state={one.state}
                  key={one.building}
                >
                  <td className="py-1 pr-3 text-foreground">
                    {buildingName(one.building)}
                  </td>
                  <td className="py-1 pr-3">
                    {one.level} of {atLeastText(one.highest)}
                  </td>
                  <td className={cn("py-1 pr-3", marked && "text-warn")}>
                    {filled(one)}
                  </td>
                  <td className={cn("py-1 pr-3", marked && "text-warn")}>
                    {waitsFor(glance, one)}
                  </td>
                  <td className="py-1 whitespace-nowrap">
                    {one.price === null ? "unknown" : whole(one.price)} of salt{" "}
                    {one.salt}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {buildingsNotes(glance).map((note) => (
        <p key={note}>{note}.</p>
      ))}
    </div>
  );
};
