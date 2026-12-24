// The fold about every kind of Cog. Facts: docs/game-data/construction.md.
import { EXCOGIA_BOOSTS } from "@/shared/construction/rules";

const KINDS: readonly [name: string, does: string, from: string][] = [
  [
    "Player cog",
    "A character. The only kind that earns Construction EXP. It boosts no other Cog; it is what the others boost",
    "your characters",
  ],
  [
    "Nooby Cog",
    "Adds a little build rate or Flaggy rate, or EXP % for every character. 1 in 10 boosts the build rate of the 4 places beside it or at its corners by 5 to 10%",
    "the first maker",
  ],
  [
    "Decent Cog",
    "As a Nooby Cog, and better. 1 in 4 boosts build rate or Flaggy rate by 8 to 15%, also for the 6 places on one side",
    "the second maker, for characters above Construction level 14",
  ],
  [
    "Superb Cog",
    "As a Decent Cog, and better. 1 in 10 boosts build rate, Flaggy rate or EXP by 12 to 40%, also for a whole row or column",
    "the third maker, above level 39",
  ],
  [
    "Ulti Cog",
    "As a Superb Cog, and better. 1 in 10 boosts build rate, Flaggy rate, EXP or the fill of Flags by 20 to 65%. The only kind that can boost Flags",
    "the fourth maker, above level 69",
  ],
  [
    "Jewel Cog",
    "Adds build rate, or EXP % for every character. It can boost its row or column by 30 to 155% build rate or EXP, more from Ruby up to Bluegem, and never the Flaggy rate. A Topaz never boosts",
    "in place of an Ulti Cog while 6 or more wait, a few a day; those not taken are lost at the daily reset",
  ],
  [
    "Yang Cog",
    "Boosts build rate and EXP for the 12 places within 2 steps. It grows with your best Construction level and adds nothing itself",
    "gem shop",
  ],
  [
    "Yin Cog, Excogia",
    `Adds build rate and Flaggy rate, and EXP % for every character, more with your best Construction level. Its four pieces joined in the right square are an Excogia: ${EXCOGIA_BOOSTS.buildRate}% build rate for every other Cog and ${EXCOGIA_BOOSTS.constructionExp}% EXP for every character`,
    "gem shop",
  ],
  [
    "Small cog",
    "Counts only in a Side column. Raises one rate of all characters: Flaggy rate, build rate or EXP. A tier higher gives much more",
    "by itself every day, onto a free Spare place; with none free it is lost",
  ],
];

export const CogKinds = () => (
  <details className="rounded-[5px] border border-border bg-panel px-3 py-2 font-mono text-[11px] text-text-dim">
    <summary className="cursor-pointer text-foreground">
      What does each kind of Cog do?
    </summary>
    <table className="mt-2 w-full">
      <thead>
        <tr className="text-left text-[10px] text-text-muted">
          <th className="font-normal">kind</th>
          <th className="font-normal">what it does</th>
          <th className="font-normal">comes from</th>
        </tr>
      </thead>
      <tbody>
        {KINDS.map(([name, does, from]) => (
          <tr className="border-t border-border-soft align-top" key={name}>
            <td className="py-1 pr-3 whitespace-nowrap text-foreground">
              {name}
            </td>
            <td className="py-1 pr-3">{does}</td>
            <td className="w-[30%] py-1">{from}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="mt-2">
      A boost counts for what lies in its shape on the Cog board; a Cog on a
      Spare place does nothing. Boosts on one place add up.
    </p>
  </details>
);
