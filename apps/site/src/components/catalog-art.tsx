import type { ReactNode } from 'react';
import type { ProductType } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from '../lib/site-say';

type ArtProps = { className?: string };

const hexPath = (cx: number, cy: number, radius: number): string => {
  const points = Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index - Math.PI / 6;
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return `${points.join(' ')} Z`;
};

function Frame({ className, children, label }: ArtProps & {
  children: ReactNode; label: string;
}) {
  return (
    <svg viewBox="0 0 220 140" fill="none" aria-hidden className={className} data-catalog-art={label}>
      {children}
    </svg>
  );
}

function PeptideHero({ className }: ArtProps) {
  const nodes: Array<[number, number]> = [[32, 74], [74, 48], [116, 80], [158, 50], [196, 76]];
  return (
    <Frame className={className} label="peptide">
      {nodes.slice(0, -1).map(([x, y], index) => {
        const [nextX, nextY] = nodes[index + 1] ?? [x, y];
        return (
          <path
            key={`${x}-${y}`}
            d={`M${x} ${y} L${nextX} ${nextY}`}
            pathLength={1}
            className="catalog-draw stroke-primary/70"
            strokeWidth="1.6"
            style={{ animationDelay: `${index * 0.18}s` }}
          />
        );
      })}
      {nodes.map(([x, y], index) => (
        <path
          key={`node-${x}`}
          d={hexPath(x, y, 14)}
          pathLength={1}
          className="catalog-draw fill-primary/10 stroke-primary"
          strokeWidth="1.6"
          style={{ animationDelay: `${0.35 + index * 0.15}s` }}
        />
      ))}
    </Frame>
  );
}

function SteroidHero({ className }: ArtProps) {
  const rings = [
    hexPath(58, 62, 26),
    hexPath(100, 62, 26),
    hexPath(142, 68, 24),
    hexPath(142, 102, 16),
  ];
  return (
    <Frame className={className} label="steroid">
      {rings.map((d, index) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          className="catalog-draw fill-primary/10 stroke-primary"
          strokeWidth="1.6"
          style={{ animationDelay: `${index * 0.22}s` }}
        />
      ))}
    </Frame>
  );
}

function SarmHero({ className }: ArtProps) {
  return (
    <Frame className={className} label="SARM">
      <path
        d="M36 36v68h78a36 36 0 0 0 0-68H36"
        pathLength={1}
        className="catalog-draw stroke-primary"
        strokeWidth="1.8"
      />
      <g className="catalog-slide">
        <path d={hexPath(168, 70, 16)} className="fill-primary/15 stroke-primary" strokeWidth="1.6" />
        <circle cx="168" cy="70" r="3" className="fill-primary" />
      </g>
    </Frame>
  );
}

function SupplementHero({ className }: ArtProps) {
  return (
    <Frame className={className} label="supplement">
      <path d="M36 48h24a14 14 0 0 1 0 28H36a14 14 0 0 1 0-28Z" pathLength={1} className="catalog-draw fill-primary/10 stroke-primary" strokeWidth="1.6" />
      <path d="M48 48v28" className="stroke-primary/50" strokeWidth="1.4" />
      <path d="M100 96c18-8 36-8 52 0-8 16-44 16-52 0Z" pathLength={1} className="catalog-draw fill-primary/15 stroke-primary" strokeWidth="1.6" style={{ animationDelay: '0.25s' }} />
      <circle cx="116" cy="84" r="2" className="fill-primary/70" />
      <circle cx="132" cy="80" r="1.6" className="fill-primary/50" />
      <path d="M186 40c10 14 16 22 16 32a16 16 0 0 1-32 0c0-10 6-18 16-32Z" pathLength={1} className="catalog-draw fill-primary/10 stroke-primary" strokeWidth="1.6" style={{ animationDelay: '0.45s' }} />
    </Frame>
  );
}

function SupplyHero({ className }: ArtProps) {
  return (
    <Frame className={className} label="supply">
      <path d="M34 28h16v8H34z" className="fill-elevated stroke-primary" strokeWidth="1.6" />
      <path d="M36 36h12v10l4 6v28a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6V52l4-6z" pathLength={1} className="catalog-draw fill-primary/10 stroke-primary" strokeWidth="1.6" />
      <path d="M32 62h20" className="stroke-primary/50" strokeWidth="1.4" />
      <g className="stroke-primary" strokeWidth="1.6">
        <rect x="92" y="58" width="46" height="14" rx="3" className="fill-primary/10" />
        <rect x="138" y="60" width="16" height="10" rx="3" className="fill-elevated" />
        <rect x="78" y="60" width="14" height="10" rx="2" className="fill-primary/20" />
      </g>
      <rect x="176" y="52" width="22" height="22" rx="4" className="fill-primary/10 stroke-primary" strokeWidth="1.6" />
      <circle cx="187" cy="63" r="4" className="fill-primary/30 stroke-none" />
    </Frame>
  );
}

/** The hero drawing of one catalog. It does not depict a person or a use. */
export function CatalogHero({ type, className }: { type: ProductType; className?: string }) {
  if (type === 'peptide') return <PeptideHero className={className} />;
  if (type === 'steroid') return <SteroidHero className={className} />;
  if (type === 'SARM') return <SarmHero className={className} />;
  if (type === 'supplement') return <SupplementHero className={className} />;
  return <SupplyHero className={className} />;
}

function GlyphFrame({ className, children, label }: ArtProps & {
  children: ReactNode; label: string;
}) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden className={className} data-catalog-glyph={label}>
      {children}
    </svg>
  );
}

/** A still glyph for the card. The kind follows the catalog, not the slug. */
export function CatalogGlyph({ type, className }: { type: ProductType; className?: string }) {
  if (type === 'peptide') {
    return (
      <GlyphFrame className={className} label="peptide">
        <path d="M14 34 L32 24 L50 36" className="stroke-primary/70" strokeWidth="2" />
        <path d={hexPath(14, 34, 8)} className="fill-primary/10 stroke-primary" strokeWidth="2" />
        <path d={hexPath(32, 24, 8)} className="fill-primary/10 stroke-primary" strokeWidth="2" />
        <path d={hexPath(50, 36, 8)} className="fill-primary/10 stroke-primary" strokeWidth="2" />
      </GlyphFrame>
    );
  }
  if (type === 'steroid') {
    return (
      <GlyphFrame className={className} label="steroid">
        <path d={hexPath(22, 28, 12)} className="fill-primary/10 stroke-primary" strokeWidth="2" />
        <path d={hexPath(40, 28, 12)} className="fill-primary/10 stroke-primary" strokeWidth="2" />
        <path d={hexPath(40, 44, 8)} className="fill-primary/15 stroke-primary" strokeWidth="2" />
      </GlyphFrame>
    );
  }
  if (type === 'SARM') {
    return (
      <GlyphFrame className={className} label="SARM">
        <path d="M10 16v32h22a16 16 0 0 0 0-32H10" className="stroke-primary" strokeWidth="2" />
        <path d={hexPath(48, 32, 8)} className="fill-primary/15 stroke-primary" strokeWidth="2" />
      </GlyphFrame>
    );
  }
  if (type === 'supplement') {
    return (
      <GlyphFrame className={className} label="supplement">
        <rect x="12" y="22" width="40" height="20" rx="10" className="fill-primary/10 stroke-primary" strokeWidth="2" />
        <path d="M32 22v20" className="stroke-primary/60" strokeWidth="2" />
      </GlyphFrame>
    );
  }
  return (
    <GlyphFrame className={className} label="supply">
      <rect x="24" y="8" width="16" height="8" rx="2" className="fill-elevated stroke-primary" strokeWidth="2" />
      <path d="M26 16h12v8l4 6v16a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6V30l4-6z" className="fill-primary/10 stroke-primary" strokeWidth="2" />
      <path d="M22 40h20" className="stroke-primary/50" strokeWidth="2" />
    </GlyphFrame>
  );
}

/** Phase bars, the same idea as the stack timeline. No person and no training tool. */
export function StackPhaseArt({ className }: ArtProps) {
  const bars = [150, 108, 72];
  return (
    <svg viewBox="0 0 220 140" fill="none" aria-hidden className={className} data-catalog-art="stack">
      {bars.map((width, index) => (
        <rect
          key={width}
          x="28"
          y={36 + index * 28}
          width={width}
          height="16"
          rx="4"
          className="catalog-grow fill-primary/20 stroke-primary"
          strokeWidth="1.4"
          style={{ animationDelay: `${index * 0.2}s` }}
        />
      ))}
    </svg>
  );
}

const foodFiles: Record<string, string> = {
  Carnes: 'carnes.jpg',
  Laticínios: 'laticinios.jpg',
  Grãos: 'graos.jpg',
  Frutas: 'frutas.jpg',
  Vegetais: 'vegetais.jpg',
  Leguminosas: 'leguminosas.jpg',
  Oleaginosas: 'oleaginosas.jpg',
  'Óleos e Gorduras': 'oleos.jpg',
  Bebidas: 'bebidas.jpg',
  Doces: 'doces.jpg',
  'Frutos do Mar': 'frutos-do-mar.jpg',
  Outros: 'outros.jpg',
};

/** The photograph of a food group; null for the groups without one. */
export const foodPhoto = (category: string): string | null => (
  foodFiles[category] ? `/catalog-art/${foodFiles[category]}` : null
);

/**
 * A public-domain photograph of the food group. It is not the measured composition.
 * Suplementos stays a drawing: the photographs of that group are branded pots.
 */
export function FoodCategoryPhoto({
  category,
  locale = 'pt',
}: {
  category: string;
  locale?: Locale;
}) {
  if (category === 'Suplementos') {
    return (
      <figure className="w-full text-primary" data-food-art="Suplementos">
        <CatalogHero type="supplement" className="h-44 w-full" />
        <figcaption className="mt-2 text-center text-[11px] text-muted">{siteSay(locale, 'Desenho da forma. Não é um produto.')}</figcaption>
      </figure>
    );
  }
  const shown = foodFiles[category] ? category : 'Carnes';
  const file = foodFiles[shown] ?? 'carnes.jpg';
  return (
    <figure className="w-full" data-food-art={shown}>
      <img
        src={`/catalog-art/${file}`}
        alt={`${siteSay(locale, 'Referência visual da categoria')} ${siteSay(locale, shown)}. ${siteSay(locale, 'Não é a composição medida.')}`}
        width={640}
        height={480}
        className="h-44 w-full rounded-2xl border border-border object-cover"
      />
      <figcaption className="mt-2 text-center text-[11px] text-muted">{siteSay(locale, 'Domínio público')}</figcaption>
    </figure>
  );
}
