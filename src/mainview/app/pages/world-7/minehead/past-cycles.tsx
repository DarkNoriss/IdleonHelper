import { Block } from "@/components/terminal/block";
import {
  type MineheadCycleLine,
  MINEHEAD_CYCLES_SHOWN,
} from "@/shared/minehead/cycle-summary";
import { whenText } from "../research/auto-words";
import { bySession } from "./auto-view";
import { cycleWords, gameText, turnText } from "./auto-words";

const Cycle = ({ cycle }: { cycle: MineheadCycleLine }) => {
  const [head, ...lines] = cycleWords(cycle);
  return (
    <li data-cycle={cycle.ended}>
      <span className="block text-foreground">{head}</span>
      {lines.map((line) => (
        <span className="block" key={line}>
          {line}
        </span>
      ))}
      {cycle.games.map((game) => (
        <details className="pl-3" data-game={game.result} key={game.start}>
          <summary className="cursor-pointer">{gameText(game)}</summary>
          <ol className="list-decimal pl-6">
            {game.turns.map((turn, i) => (
              <li key={i}>{turnText(turn)}</li>
            ))}
          </ol>
        </details>
      ))}
    </li>
  );
};

/** What Minehead Auto did, closed until it is asked for: by Minehead session,
 *  and a game opens to its Turns. */
export const PastCycles = ({
  cycles,
}: {
  cycles: readonly MineheadCycleLine[];
}) => (
  <Block className="mt-3 mb-0" tag="auto" title="past Minehead Cycles">
    <details className="font-mono text-[11px] text-text-dim">
      <summary className="cursor-pointer text-foreground">
        the last {MINEHEAD_CYCLES_SHOWN}, newest first
      </summary>
      {cycles.length === 0 && <p className="mt-2">none yet</p>}
      {bySession(cycles).map((session) => (
        <section
          className="mt-3"
          data-session={session[0]!.sessionId}
          key={session[0]!.sessionId}
        >
          <h3 className="text-[10px] text-text-muted">
            {`Minehead session, Minehead Cycles since ${whenText(session.at(-1)!.start)}`}
          </h3>
          <ol className="mt-1 flex flex-col gap-2 leading-[1.5]">
            {session.map((cycle) => (
              <Cycle cycle={cycle} key={cycle.start} />
            ))}
          </ol>
        </section>
      ))}
    </details>
  </Block>
);
