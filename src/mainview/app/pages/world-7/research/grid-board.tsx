import type { ReactNode } from "react";
import { shapeColor } from "./colors";
import type { SquareGlance } from "./glance";
import { COLUMNS, squareAt } from "./words";

/** From one Grid square to the next, as in the game. */
export const PITCH = 30;
export const SIZE = 27;

/** The Research grid's squares in use: levels, the Grid shape that raises
 *  each, and with `showOpen` those that take a Research Point. `children` are
 *  drawn on top, with square 0 of the grid at 0, 0. */
export const GridBoard = ({
  squares,
  showOpen = false,
  children,
}: {
  squares: readonly SquareGlance[];
  showOpen?: boolean;
  children?: ReactNode;
}) => {
  const columns = squares.map(({ index }) => index % COLUMNS);
  const rows = squares.map(({ index }) => Math.floor(index / COLUMNS));
  const [left, top] = [Math.min(...columns), Math.min(...rows)];
  const width = (Math.max(...columns) - left + 1) * PITCH;
  const height = (Math.max(...rows) - top + 1) * PITCH;
  return (
    <svg
      className="w-full max-w-[460px] font-mono"
      viewBox={`-2 -2 ${width + 1} ${height + 1}`}
    >
      <title>Research grid</title>
      {squares.map((square) => {
        const { index, level, maxLevel, shape } = square;
        const fill = ((SIZE - 2) * Math.min(level, maxLevel)) / maxLevel;
        return (
          <g
            data-shape={shape ?? undefined}
            data-square={index}
            data-takes-point={showOpen && square.takesPoint ? "" : undefined}
            key={index}
            transform={`translate(${((index % COLUMNS) - left) * PITCH} ${(Math.floor(index / COLUMNS) - top) * PITCH})`}
          >
            <title>
              {`${squareAt(index)} ${square.name}: level ${level} of ${maxLevel}`}
            </title>
            <rect
              fill="var(--panel-2)"
              height={SIZE}
              stroke={shape === null ? "var(--border)" : shapeColor(shape)}
              strokeWidth={shape === null ? 1 : 1.6}
              width={SIZE}
            />
            <rect
              fill={square.isExp ? "var(--primary-dim)" : "var(--text-muted)"}
              height={fill}
              opacity={0.55}
              width={SIZE - 2}
              x={1}
              y={SIZE - 1 - fill}
            />
            <text
              fill="var(--foreground)"
              fontSize={7.5}
              textAnchor="middle"
              x={SIZE / 2}
              y={10}
            >
              {squareAt(index)}
            </text>
            <text
              fill="var(--text-dim)"
              fontSize={7}
              textAnchor="middle"
              x={SIZE / 2}
              y={22}
            >
              {`${level}/${maxLevel}`}
            </text>
            {showOpen && square.takesPoint && (
              <circle cx={SIZE - 1} cy={1} fill="var(--amber)" r={3.5} />
            )}
          </g>
        );
      })}
      {children && (
        <g transform={`translate(${-left * PITCH} ${-top * PITCH})`}>
          {children}
        </g>
      )}
    </svg>
  );
};

export const GridLegend = ({ showOpen = false }: { showOpen?: boolean }) => (
  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-text-dim">
    <span>
      <span className="text-primary-dim">■</span> EXP square
    </span>
    <span>border: the Grid shape that raises it</span>
    {showOpen && (
      <span>
        <span className="text-amber">●</span> takes a level
      </span>
    )}
  </div>
);
