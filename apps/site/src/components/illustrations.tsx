import type { ReactNode } from 'react';
import { cn } from '@x-nurse/ui';

/**
 * Inline-SVG illustration system for the public site (005/NFR-009). Hand-drawn geometric line
 * art in the approved "dark lab + electric blue" direction; no external assets and no new deps.
 * Every piece is decorative (`aria-hidden`) and inherits the design tokens via Tailwind classes.
 */

type ArtProps = { className?: string };

function Svg({ className, viewBox, children }: ArtProps & { viewBox: string; children: ReactNode }) {
  return (
    <svg viewBox={viewBox} fill="none" aria-hidden className={className}>
      {children}
    </svg>
  );
}

/** Peptide chain: linked hexagon nodes with bonds. */
export function MoleculeArt({ className }: ArtProps) {
  return (
    <Svg viewBox="0 0 200 120" className={className}>
      <g className="stroke-primary/50" strokeWidth="1.5">
        <path d="M40 60l22 12M84 72l22-12M128 60l22 12" />
      </g>
      {[
        [28, 56], [72, 68], [116, 56], [160, 68],
      ].map(([x, y], i) => (
        <g key={i}>
          <polygon
            points={`${x},${y - 14} ${x + 12},${y - 7} ${x + 12},${y + 7} ${x},${y + 14} ${x - 12},${y + 7} ${x - 12},${y - 7}`}
            className={i % 2 ? 'fill-primary/10 stroke-primary' : 'fill-elevated stroke-primary/70'}
            strokeWidth="1.5"
          />
          <circle cx={x} cy={y} r="2.5" className="fill-primary" />
        </g>
      ))}
      <circle cx="184" cy="34" r="3" className="fill-primary/40" />
      <circle cx="14" cy="88" r="2" className="fill-primary/30" />
    </Svg>
  );
}

/** Deterministic product glyph: vial, ampoule, or droplet picked from the product slug. */
export function ProductGlyph({ seed, className }: { seed: string; className?: string }) {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const variant = hash % 3;
  return (
    <Svg viewBox="0 0 64 64" className={className}>
      {variant === 0 ? (
        <g strokeWidth="2" className="stroke-primary">
          <rect x="24" y="10" width="16" height="8" rx="2" className="fill-elevated" />
          <path d="M26 18h12v8l4 6v18a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6V32l4-6z" className="fill-primary/10" />
          <path d="M22 40h20" className="stroke-primary/60" />
          <path d="M22 40v10a6 6 0 0 0 6 6h8a6 6 0 0 0 6-6V40z" className="fill-primary/25 stroke-none" />
        </g>
      ) : variant === 1 ? (
        <g strokeWidth="2" className="stroke-primary">
          <path d="M32 8l4 10h-8z" className="fill-elevated" />
          <path d="M28 18h8l6 12v16a10 10 0 0 1-20 0V30z" className="fill-primary/10" />
          <path d="M22 42h20" className="stroke-primary/60" />
          <path d="M22 42v4a10 10 0 0 0 20 0v-4z" className="fill-primary/25 stroke-none" />
          <circle cx="32" cy="49" r="2.5" className="fill-primary stroke-none" />
        </g>
      ) : (
        <g strokeWidth="2" className="stroke-primary">
          <path d="M32 8c8 12 14 20 14 28a14 14 0 0 1-28 0c0-8 6-16 14-28z" className="fill-primary/10" />
          <path d="M18 38a14 14 0 0 0 28 0" className="stroke-primary/60" />
          <path d="M22 40a10 10 0 0 0 20 0c0-1-.5-2-1.2-2H23.2c-.7 0-1.2 1-1.2 2z" className="fill-primary/25 stroke-none" />
          <circle cx="27" cy="30" r="2" className="fill-primary stroke-none" />
        </g>
      )}
    </Svg>
  );
}

/** Decorative hero composition: molecule chain + measurement ticks + orbit rings. */
export function HeroArt({ className }: ArtProps) {
  return (
    <Svg viewBox="0 0 480 480" className={className}>
      <circle cx="240" cy="240" r="200" className="stroke-primary/15" strokeWidth="1" strokeDasharray="3 6" />
      <circle cx="240" cy="240" r="150" className="stroke-primary/20" strokeWidth="1" />
      <g className="stroke-primary/40" strokeWidth="1.5">
        <path d="M96 268l34 17M164 285l34-17M232 268l34 17M300 285l34-17" />
      </g>
      {[
        [80, 260], [148, 278], [216, 260], [284, 278], [352, 260],
      ].map(([x, y], i) => (
        <polygon
          key={i}
          points={`${x},${y - 16} ${x + 14},${y - 8} ${x + 14},${y + 8} ${x},${y + 16} ${x - 14},${y + 8} ${x - 14},${y - 8}`}
          className={i % 2 ? 'fill-primary/15 stroke-primary/80' : 'fill-card stroke-primary/50'}
          strokeWidth="1.5"
        />
      ))}
      <g className="stroke-primary/30" strokeWidth="2" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, i) => {
          const y = 120 + i * 12;
          return <path key={i} d={`M390 ${y}h${i % 4 === 0 ? 26 : 14}`} />;
        })}
      </g>
      <circle cx="120" cy="110" r="4" className="fill-primary/50" />
      <circle cx="360" cy="150" r="3" className="fill-primary/40" />
      <circle cx="410" cy="330" r="5" className="fill-primary/30" />
      <circle cx="70" cy="380" r="3" className="fill-primary/40" />
    </Svg>
  );
}

/** Empty catalog: an open flask with a magnifier and sparkles. */
export function EmptyCatalogArt({ className }: ArtProps) {
  return (
    <Svg viewBox="0 0 240 180" className={className}>
      <ellipse cx="120" cy="158" rx="72" ry="8" className="fill-elevated" />
      <g strokeWidth="2.5" className="stroke-primary/80">
        <path d="M104 28h32" strokeLinecap="round" />
        <path d="M108 28v34l-26 52a16 16 0 0 0 14 24h48a16 16 0 0 0 14-24l-26-52V28" className="fill-primary/5" />
        <path d="M90 108h60" className="stroke-primary/40" />
        <path d="M90 108l-8 16a16 16 0 0 0 14 24h48a16 16 0 0 0 14-24l-8-16" className="fill-primary/15 stroke-none" />
      </g>
      <circle cx="106" cy="122" r="3" className="fill-primary/60" />
      <circle cx="128" cy="130" r="2" className="fill-primary/50" />
      <g strokeWidth="2.5" className="stroke-muted">
        <circle cx="176" cy="52" r="18" className="fill-card" />
        <path d="M189 65l14 14" strokeLinecap="round" />
      </g>
      <path d="M176 44v16M168 52h16" className="stroke-muted" strokeWidth="2" strokeLinecap="round" />
      <path d="M52 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" className="fill-primary/40" />
      <path d="M198 110l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" className="fill-primary/30" />
    </Svg>
  );
}

/** Coming soon: a flask on a stand with a clock. */
export function ComingSoonArt({ className }: ArtProps) {
  return (
    <Svg viewBox="0 0 240 180" className={className}>
      <ellipse cx="120" cy="160" rx="76" ry="8" className="fill-elevated" />
      <g strokeWidth="2.5" className="stroke-primary/80">
        <path d="M88 148h64" strokeLinecap="round" />
        <path d="M106 60h28l10 66a8 8 0 0 1-8 10h-32a8 8 0 0 1-8-10z" className="fill-primary/5" />
        <path d="M99 104h42" className="stroke-primary/40" />
        <path d="M99 104l-3 20a8 8 0 0 0 8 10h32a8 8 0 0 0 8-10l-3-20" className="fill-primary/15 stroke-none" />
        <path d="M102 60h36" strokeLinecap="round" />
      </g>
      <circle cx="114" cy="118" r="3" className="fill-primary/60" />
      <circle cx="128" cy="124" r="2" className="fill-primary/50" />
      <g strokeWidth="2.5" className="stroke-primary">
        <circle cx="176" cy="44" r="20" className="fill-card" />
        <path d="M176 32v12l8 6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M52 52l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" className="fill-primary/40" />
    </Svg>
  );
}

/** Not found: a broken molecule bond. */
export function NotFoundArt({ className }: ArtProps) {
  return (
    <Svg viewBox="0 0 240 180" className={className}>
      <ellipse cx="120" cy="160" rx="72" ry="8" className="fill-elevated" />
      <g strokeWidth="2" className="stroke-primary/50">
        <path d="M74 96l20 11" />
        <path d="M146 107l20-11" strokeDasharray="4 5" />
      </g>
      {[
        [62, 92], [106, 104], [178, 92],
      ].map(([x, y], i) => (
        <polygon
          key={i}
          points={`${x},${y - 18} ${x + 16},${y - 9} ${x + 16},${y + 9} ${x},${y + 18} ${x - 16},${y + 9} ${x - 16},${y - 9}`}
          className={i === 1 ? 'fill-primary/10 stroke-primary' : 'fill-card stroke-primary/50'}
          strokeWidth="2"
        />
      ))}
      <path d="M138 60l8-8M146 60l-8-8" className="stroke-danger" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="106" cy="104" r="3" className="fill-primary" />
      <path d="M200 130l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" className="fill-primary/30" />
    </Svg>
  );
}

/** Deterministic training glyph: barbell, dumbbell, or kettlebell picked from the name/id seed. */
export function TrainingGlyph({ seed, className }: { seed: string; className?: string }) {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const variant = hash % 3;
  return (
    <Svg viewBox="0 0 64 64" className={className}>
      {variant === 0 ? (
        <g strokeWidth="2.5" className="stroke-primary" strokeLinecap="round">
          <path d="M10 32h44" />
          <rect x="14" y="20" width="8" height="24" rx="2" className="fill-primary/15" />
          <rect x="42" y="20" width="8" height="24" rx="2" className="fill-primary/15" />
          <rect x="6" y="24" width="6" height="16" rx="2" className="fill-primary/25" />
          <rect x="52" y="24" width="6" height="16" rx="2" className="fill-primary/25" />
        </g>
      ) : variant === 1 ? (
        <g strokeWidth="2.5" className="stroke-primary" strokeLinecap="round">
          <path d="M22 40l20-16" />
          <rect x="12" y="36" width="12" height="16" rx="3" transform="rotate(-45 18 44)" className="fill-primary/15" />
          <rect x="40" y="12" width="12" height="16" rx="3" transform="rotate(-45 46 20)" className="fill-primary/25" />
        </g>
      ) : (
        <g strokeWidth="2.5" className="stroke-primary">
          <path d="M24 22a8 8 0 0 1 16 0" strokeLinecap="round" />
          <path d="M24 22h16l4 10a14 14 0 0 1-28 0l4-10z" className="fill-primary/10" />
          <path d="M20 40a12 12 0 0 0 24 0" className="stroke-primary/50" strokeLinecap="round" />
        </g>
      )}
    </Svg>
  );
}

/** Empty structure: a barbell resting on a rack with a clock. */
export function StructureArt({ className }: ArtProps) {
  return (
    <Svg viewBox="0 0 240 180" className={className}>
      <ellipse cx="120" cy="160" rx="72" ry="8" className="fill-elevated" />
      <g strokeWidth="2.5" className="stroke-primary/80" strokeLinecap="round">
        <path d="M60 128h120" className="stroke-primary/40" />
        <path d="M70 128v14M170 128v14" />
        <path d="M46 92h148" />
        <rect x="56" y="76" width="14" height="32" rx="3" className="fill-primary/15" />
        <rect x="170" y="76" width="14" height="32" rx="3" className="fill-primary/15" />
        <rect x="40" y="82" width="10" height="20" rx="3" className="fill-primary/25" />
        <rect x="190" y="82" width="10" height="20" rx="3" className="fill-primary/25" />
      </g>
      <g strokeWidth="2.5" className="stroke-primary">
        <circle cx="186" cy="42" r="18" className="fill-card" />
        <path d="M186 32v10l7 5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M52 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" className="fill-primary/40" />
    </Svg>
  );
}

/** Framed art panel used by empty/coming-soon/404 states. */
export function ArtPanel({ className, children }: ArtProps & { children: ReactNode }) {
  return (
    <div className={cn('relative mx-auto w-full max-w-xs overflow-hidden rounded-2xl border border-border bg-card', className)}>
      <div className="bg-grid absolute inset-0 opacity-40" aria-hidden />
      <div className="relative p-6">{children}</div>
    </div>
  );
}
