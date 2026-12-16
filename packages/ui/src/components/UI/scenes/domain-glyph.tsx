import type { ReactNode } from 'react';
import type { FigureKind } from '../../../scene-layout';

const soft = { fill: 'currentColor', fillOpacity: 0.16 };
const line = { stroke: 'currentColor', strokeWidth: 2.2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

const drawings: Record<FigureKind, ReactNode> = {
  peptide: <>
    <path d="M10 40 22 26 34 38 46 22 56 32" {...line} />
    {[[10, 40], [22, 26], [34, 38], [46, 22], [56, 32]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="currentColor" />)}
  </>,
  steroid: <>
    <path d="M28 6h8l-1 9 3 4v3c6 2 8 6 8 11v21a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V33c0-5 2-9 8-11v-3l3-4z" {...soft} {...line} />
    <path d="M19 38h26v16a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3z" fill="currentColor" fillOpacity="0.75" />
  </>,
  SARM: <>
    <circle cx="32" cy="32" r="24" {...soft} {...line} />
    <path d="M32 12v5M32 47v5M12 32h5M47 32h5" {...line} />
    <rect x="27" y="17" width="10" height="26" rx="5" transform="rotate(45 32 30)" fill="currentColor" />
  </>,
  supplement: <>
    <path d="M19 8h26v9H19zM21 17h22c5 3 7 7 7 12v23a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V29c0-5 2-9 7-12z" {...soft} {...line} />
    <path d="m22 48 8-8M34 50h10M36 36l7 7" {...line} strokeWidth="6" />
  </>,
  supply: <>
    <rect x="10" y="8" width="44" height="48" rx="4" {...soft} {...line} />
    <path d="M10 24h44M10 40h44M32 8v48" {...line} />
    <rect x="34" y="26" width="18" height="12" fill="currentColor" />
  </>,
  stack: <>
    <rect x="8" y="46" width="48" height="10" rx="2" fill="currentColor" />
    <rect x="12" y="34" width="36" height="10" rx="2" {...soft} {...line} />
    <rect x="18" y="22" width="34" height="10" rx="2" fill="currentColor" fillOpacity="0.6" />
    <rect x="26" y="10" width="18" height="10" rx="2" {...soft} {...line} />
  </>,
  food: <>
    <circle cx="32" cy="32" r="25" {...soft} {...line} />
    <path d="M32 32V14a18 18 0 0 1 16 26z" fill="currentColor" />
    <path d="M32 32 18 43a18 18 0 0 1 14-29z" fill="currentColor" fillOpacity="0.45" />
  </>,
  exercise: <>
    <circle cx="32" cy="11" r="6" {...soft} {...line} />
    <path d="M20 22h24l6 18M20 22l-6 18M24 22v16l-3 19M40 22v16l3 19M24 38h16" {...line} />
    <path d="M23 23h18v8H23z" fill="currentColor" />
  </>,
  program: <>
    <path d="M6 32h52" {...line} />
    <rect x="12" y="14" width="8" height="36" rx="2" fill="currentColor" />
    <rect x="44" y="14" width="8" height="36" rx="2" fill="currentColor" />
    <rect x="21" y="21" width="5" height="22" rx="2" {...soft} {...line} />
    <rect x="38" y="21" width="5" height="22" rx="2" {...soft} {...line} />
  </>,
};

/** The flat drawing of one domain, in the color of its text (decision 0026). */
export function DomainGlyph({ kind, className }: { kind: FigureKind; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden className={className} data-domain-glyph={kind}>
      {drawings[kind]}
    </svg>
  );
}
