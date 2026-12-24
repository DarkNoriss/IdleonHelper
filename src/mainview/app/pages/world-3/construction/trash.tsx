// What the trash row opens to: the full list of Surplus Cogs.
import { placeText } from "@/shared/construction/place-words";
import { cogAt, cogName, givesText } from "./cog-words";
import type { ConstructionGlance } from "./glance";
import { trashList } from "./jobs-words";
import { NO_PLAN } from "./plan-words";
import type { BoardPlanState } from "./use-board-plan";

const HEAD = ["Spare place", "Cog", "what it gives"];

export const TrashDetail = ({
  glance,
  plan,
}: {
  glance: ConstructionGlance;
  plan: BoardPlanState;
}) => {
  const { unread } = glance.jobs.trash;
  if (plan.kind !== "ready") {
    return (
      <p className="font-mono text-[11px] text-text-dim">
        A Cog that the plan for the Cog board uses must not be in the list, so
        the list{" "}
        {plan.kind === "planning"
          ? "waits for the plan. Planning…"
          : `needs the plan. ${NO_PLAN[plan.kind]}.`}
      </p>
    );
  }
  const surplus = trashList(glance, plan.plan);
  return (
    <div className="flex flex-col gap-2 font-mono text-[11px] text-text-dim">
      <p>
        {surplus.length === 0
          ? "The list is empty: no Cog on a Spare place is Surplus."
          : "Enough other Cogs that stay are at least as good as each of these in everything it gives. A trashed Cog is gone for good."}
      </p>
      <p>
        The list is made from this Save and the plan for the Cog board: a Cog
        that the plan uses is not in it.
      </p>
      {unread > 0 && (
        <p>
          A Cog whose numbers cannot be read is never in this list ({unread} on
          Spare places).
        </p>
      )}
      {surplus.length > 0 && (
        <div className="max-h-[420px] overflow-y-auto">
          <table className="w-full">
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
              {surplus.map((place) => {
                const cog = cogAt(glance, glance.today, place);
                return (
                  cog && (
                    <tr
                      className="border-t border-border-soft align-top"
                      data-surplus={place}
                      key={place}
                    >
                      <td className="py-1 pr-3 whitespace-nowrap">
                        {placeText(place)}
                      </td>
                      <td className="py-1 pr-3 whitespace-nowrap text-foreground">
                        {cogName(cog)}
                      </td>
                      <td className="py-1">{givesText(cog)}</td>
                    </tr>
                  )
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
