import { STRAND_LIMIT } from '../../../scene-layout';

const GAP = 22;
const DROP = 9;

/** Chains hung from a rail: the drawing of the curtain scene. */
export function CurtainArt({ strands, selected = null, className }: {
  strands: readonly (readonly string[])[]; selected?: number | null; className?: string;
}) {
  const deepest = Math.min(STRAND_LIMIT, Math.max(1, ...strands.map((strand) => strand.length)));
  const width = strands.length * GAP + 20;
  const height = 26 + deepest * DROP;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMinYMin meet" fill="none" aria-hidden className={className} data-curtain={strands.length}>
      <path d={`M0 6H${width}`} stroke="var(--color-muted)" strokeWidth="3" />
      {strands.map((strand, at) => {
        const x = 20 + at * GAP;
        const beads = strand.slice(0, STRAND_LIMIT);
        const chosen = selected === at;
        return (
          // The strand position is its identity: the drawing is rebuilt with the list.
          // eslint-disable-next-line react/no-array-index-key
          <g key={at} opacity={selected === null || chosen ? 1 : 0.45}>
            <path d={`M${x} 6V${14 + beads.length * DROP}`} stroke="var(--color-subtle)" />
            {beads.map((color, bead) => (
              // eslint-disable-next-line react/no-array-index-key
              <circle key={bead} cx={x} cy={18 + bead * DROP} r={chosen ? 5.6 : 4.2} fill={color} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
