import type { ReactNode, SVGProps } from 'react';
import type { DomainKind } from '../lib/home-domains';

/**
 * Illustrations of the compound catalogs on the home page (005/FR-027). Each one draws what the
 * catalog is about, in `currentColor`, and reads both as a wide scene and as a small glyph of
 * the catalog map: `weight` thickens the lines for the small size. Decorative: no person, no
 * dose, and no exact chemical structure.
 */
export type CompoundKind = Exclude<DomainKind, 'food' | 'exercise' | 'program'>;

type ArtProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { weight?: number };

const hexagon = (cx: number, cy: number, radius: number): string => `${Array.from({ length: 6 }, (_, index) => {
  const angle = (Math.PI / 3) * index - Math.PI / 2;
  return `${index ? 'L' : 'M'}${(cx + radius * Math.cos(angle)).toFixed(1)} ${(cy + radius * Math.sin(angle)).toFixed(1)}`;
}).join('')}Z`;

/** A chain of residues that folds into a helix. */
function Peptide() {
  const beads = Array.from({ length: 11 }, (_, index) => ({
    x: 30 + index * 26, y: 100 + Math.sin(index * 0.95) * 46, front: Math.cos(index * 0.95) > 0,
  }));
  return (
    <>
      <path d={beads.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x} ${y.toFixed(1)}`).join('')} strokeOpacity=".55" />
      {beads.map(({ x, y, front }) => (
        <circle key={x} cx={x} cy={y.toFixed(1)} r={front ? 17 : 12} className="fill-card" />
      ))}
      {beads.map(({ x, y, front }) => (
        <circle key={x} cx={x} cy={y.toFixed(1)} r={front ? 17 : 12} fill="currentColor" fillOpacity={front ? 0.4 : 0.14} />
      ))}
    </>
  );
}

/** The four fused rings every steroid shares. */
function Steroid() {
  const side = 38;
  const half = side * Math.cos(Math.PI / 6);
  return (
    <g fill="currentColor" fillOpacity=".16">
      <path d={hexagon(84, 130, side)} />
      <path d={hexagon(84 + half * 2, 130, side)} fillOpacity=".3" />
      <path d={hexagon(84 + half * 3, 130 - side * 1.5, side)} />
      <path d={`M${84 + half * 4} ${130 - side * 2}l36-12 23 31-23 31-36-12Z`} fillOpacity=".4" />
      <path d={`M${84 + half * 4 + 36} ${118 - side * 2}V20M${84 - half} 149l-30 17`} fill="none" />
      <circle cx={84 + half * 4 + 36} cy="14" r="8" fillOpacity=".5" />
      <circle cx={84 - half - 36} cy="170" r="8" fillOpacity=".5" />
    </g>
  );
}

/** A molecule that fits one receptor only. */
function Sarm() {
  return (
    <>
      <path d="M20 190v-58h62l38 38 38-38h142v58" fill="currentColor" fillOpacity=".16" />
      <path d="M214 132l24 24 24-24" fill="currentColor" fillOpacity=".06" strokeOpacity=".5" />
      <g className="catalog-slide">
        <path d={hexagon(120, 84, 44)} fill="currentColor" fillOpacity=".4" />
        <path d={hexagon(120, 84, 22)} />
        <path d="M158 62l34-20" />
        <circle cx="202" cy="36" r="12" fill="currentColor" fillOpacity=".25" />
      </g>
    </>
  );
}

/** Capsule, leaf, and a scoop of powder. */
function Supplement() {
  return (
    <g fill="currentColor" fillOpacity=".16">
      <g transform="rotate(-32 92 92)">
        <rect x="26" y="62" width="132" height="60" rx="30" />
        <path d="M92 62h36a30 30 0 0 1 0 60H92Z" fillOpacity=".4" />
      </g>
      <path d="M186 96c0-46 34-70 92-74 4 60-22 94-70 92-14 0-22-8-22-18Z" fillOpacity=".3" />
      <path d="M170 136c20-44 48-70 84-92" fill="none" />
      <path d="M160 160h96a48 30 0 0 1-96 0Z" fillOpacity=".4" />
      <path d="M256 162h44M176 158c16-22 46-22 64 0" />
    </g>
  );
}

/** A vial, a blister, and an ampoule. */
function Supply() {
  return (
    <g fill="currentColor" fillOpacity=".16">
      <rect x="40" y="22" width="52" height="20" rx="5" fillOpacity=".4" />
      <path d="M46 42h40v12l16 18v94a12 12 0 0 1-12 12H42a12 12 0 0 1-12-12V72l16-18Z" />
      <path d="M30 116h72v50a12 12 0 0 1-12 12H42a12 12 0 0 1-12-12Z" fillOpacity=".4" />
      <rect x="128" y="50" width="98" height="128" rx="12" />
      {[[154, 80], [200, 80], [154, 114], [200, 114], [154, 148], [200, 148]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="12" fillOpacity=".4" />
      ))}
      <path d="M262 22h16l-2 34c12 8 16 16 16 28v82a12 12 0 0 1-12 12h-20a12 12 0 0 1-12-12V84c0-12 4-20 16-28Z" />
    </g>
  );
}

/** Compounds laid over the weeks of a cycle. */
function Stack() {
  const bars = [[24, 190], [70, 226], [130, 120], [24, 96]];
  return (
    <>
      <path d="M24 184h272M92 184v-8M160 184v-8M228 184v-8" strokeOpacity=".5" />
      {bars.map(([x, width], index) => (
        <rect key={`${x}-${width}`} x={x} y={22 + index * 38} width={width} height="26" rx="13" fill="currentColor" fillOpacity={0.45 - index * 0.09} className="catalog-grow" style={{ animationDelay: `${index * 0.15}s` }} />
      ))}
    </>
  );
}

const drawings: Record<CompoundKind, () => ReactNode> = {
  peptide: Peptide,
  steroid: Steroid,
  SARM: Sarm,
  supplement: Supplement,
  supply: Supply,
  stack: Stack,
};

export function CompoundArt({ kind, weight = 3, ...svg }: ArtProps & { kind: CompoundKind }) {
  const Drawing = drawings[kind];
  return (
    <svg viewBox="0 0 320 200" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-compound-art={kind} {...svg}>
      <Drawing />
    </svg>
  );
}

export { hexagon };
