// What the trash row opens to: the full list of Surplus Cogs.
import { cogAt, cogName, givesText } from "./cog-words";
import type { ConstructionGlance } from "./glance";
import { placeText } from "./words";

const HEAD = ["Spare place", "Cog", "what it gives"];

export const TrashDetail = ({ glance }: { glance: ConstructionGlance }) => {
  const { surplus, unread } = glance.jobs.trash;
  return (
    <div className="flex flex-col gap-2 font-mono text-[11px] text-text-dim">
      <p>
        {surplus.length === 0
          ? "The list is empty: no Cog on a Spare place is Surplus."
          : "Enough other Cogs that stay are at least as good as each of these in everything it gives. A trashed Cog is gone for good."}
      </p>
      <p>
        The list is made from this Save, with the Cogs as they lie in it, and
        not from a plan for the Cog board.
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
