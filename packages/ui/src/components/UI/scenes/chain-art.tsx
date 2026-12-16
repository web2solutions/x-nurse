import { useId } from 'react';
import { residueInfo, residueLegend } from '../../../residues';

const GAP = 30;
const ROW = 22;

/** The color of each residue of a chain, by side-chain class. */
export const chainColors = (tokens: readonly string[]): string[] => (
  tokens.map((token) => residueLegend[residueInfo(token).kind].color)
);

/** A published chain as beads on a wave. Long chains wrap, so a bead never gets too small. */
export function ChainArt({ tokens, selected = null, className }: {
  tokens: readonly string[]; selected?: number | null; className?: string;
}) {
  const colors = chainColors(tokens);
  const id = useId();
  const tones = [...new Set(colors)];
  const widest = Math.max(14, Math.ceil(Math.sqrt(colors.length * 4)));
  // Even rows: the last one never holds a single bead.
  const perRow = Math.max(1, Math.ceil(colors.length / Math.ceil(colors.length / widest)));
  const spots = colors.map((color, index) => {
    const row = Math.floor(index / perRow);
    const place = index % perRow;
    // Every other row runs back, so the thread stays one line.
    const column = row % 2 ? perRow - 1 - place : place;
    return {
      color, x: 20 + column * GAP, y: 26 + row * (ROW * 2) + Math.sin(column * 1.1) * 9,
    };
  });
  const width = 40 + (Math.min(perRow, colors.length) - 1) * GAP;
  const height = 52 + (Math.ceil(colors.length / perRow) - 1) * ROW * 2;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden className={className} data-chain={colors.length}>
      <defs>
        {tones.map((tone, index) => (
          <radialGradient key={tone} id={`${id}${index}`} cx="0.34" cy="0.28" r="0.85">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.28" stopColor={tone} />
            <stop offset="0.62" stopColor={tone} />
            <stop offset="1" stopColor="#0b1220" />
          </radialGradient>
        ))}
      </defs>
      <polyline points={spots.map(({ x, y }) => `${x},${y.toFixed(1)}`).join(' ')} stroke="var(--color-subtle)" strokeWidth="4" strokeLinejoin="round" />
      {spots.map(({ color, x, y }, index) => (
        <circle key={`${x}-${y}`} cx={x} cy={y.toFixed(1)} r={selected === index ? 15 : 12.5} fill={`url(#${id}${tones.indexOf(color)})`} stroke={selected === index ? 'var(--color-foreground)' : 'none'} strokeWidth="2.5" />
      ))}
    </svg>
  );
}
