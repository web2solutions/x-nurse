import { memo, useId, type ReactNode } from 'react';
import type { PlateFood } from '@x-nurse/contracts';
import { cn } from '../../cn';
import {
  arrange, drawingOf, drops, pools, type Drawing,
} from '../../plate-drawing';

// Food keeps its own colors in every theme; the ring and the text use the shared tokens.

type Piece = { x: number; y: number; turn: number; tone: number };

/** Pieces spread like seeds in a flower: even, and the same on every render. */
function pieces(usual: number, reach: number, size: number): Piece[] {
  const count = Math.max(1, Math.round(usual * size * size));
  return Array.from({ length: count }, (_, index) => {
    const angle = index * 2.39996 + 0.6;
    const distance = count === 1 ? 0 : reach * size * Math.sqrt((index + 0.5) / count);
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance * 0.9,
      turn: (index * 77) % 360,
      tone: (index * 7) % 5,
    };
  });
}

const each = (
  usual: number,
  reach: number,
  size: number,
  draw: (piece: Piece) => ReactNode,
): ReactNode => pieces(usual, reach, size).map((piece) => (
  <g key={`${piece.x}:${piece.y}`} transform={`${'translate('}${piece.x.toFixed(1)} ${piece.y.toFixed(1)}${') rotate('}${piece.turn})`}>
    {draw(piece)}
  </g>
));

const filletShape = 'M-46 6C-44-21 4-29 40-14 52-7 44 15 26 22-4 31-44 26-46 6Z';

function fillet(size: number, body: string, side: string, marks: ReactNode): ReactNode {
  return (
    <g transform={`${'scale('}${size.toFixed(3)}${') rotate(-14)'}`}>
      <path d={filletShape} fill="#3a2a1c" opacity="0.25" transform={'translate(3 9)'} />
      <path d={filletShape} fill={side} transform={'translate(1 5)'} />
      <path d={filletShape} fill={body} />
      <path d="M-38-2C-30-16 2-22 34-11" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" fill="none" strokeLinecap={'round'} />
      {marks}
    </g>
  );
}

const grill = (color: string) => (
  <path d="M-30-9-8 23M-12-17 12 24M8-20 30 15" stroke={color} strokeWidth="4.5" strokeLinecap={'round'} fill="none" />
);

/** Broccoli and cauliflower: the same head in other colors, from the back to the light. */
function florets(size: number, [left, right, top, light]: readonly string[]) {
  return each(5, 29, size, ({ turn }) => (
    <g transform={`${'rotate('}${-turn})`}>
      <path d="M-5 2h10l3 16h-16Z" fill="#a9c26b" />
      <circle cx="-9" r="9" fill={left} />
      <circle cx="9" r="9" fill={right} />
      <circle cy="-8" r="11" fill={top} />
      <path d="M-4-12h.1M5-9h.1M-10-3h.1M9-3h.1M0-4h.1" stroke={light} strokeWidth="4" strokeLinecap={'round'} />
    </g>
  ));
}

/** Strips of pepper, in the color of its skin. */
function strips(size: number, skin: string, flesh: string): ReactNode {
  return each(8, 27, size, () => (
    <g fill="none" strokeLinecap={'round'}>
      <path d="M-14 4C-9-9 9-9 14 4" stroke={skin} strokeWidth="8" />
      <path d="M-14 4C-9-9 9-9 14 4" stroke={flesh} strokeWidth="4.4" />
    </g>
  ));
}

function leaves(size: number, tones: readonly string[], vein: string): ReactNode {
  return each(11, 30, size, ({ tone }) => (
    <>
      <path d="M0-17C15-10 13 10 0 17-13 10-15-10 0-17Z" fill={tones[tone % tones.length]!} />
      <path d="M0-14V15M0-4 6-9M0-4-6-9M0 5 6 0M0 5-6 0" stroke={vein} strokeWidth="1.1" fill="none" opacity="0.75" />
    </>
  ));
}

function grains(
  size: number,
  base: string,
  usual: number,
  reach: number,
  draw: (piece: Piece) => ReactNode,
): ReactNode {
  return (
    <>
      <ellipse cy={4} rx={(reach + 5) * size} ry={(reach + 3) * 0.9 * size} fill="#3a2a1c" opacity="0.2" />
      <ellipse rx={(reach + 4) * size} ry={(reach + 3) * 0.9 * size} fill={base} />
      {each(usual, reach, size, draw)}
    </>
  );
}

const slice = (edge: string, face: string, radius: number, center: ReactNode) => (
  <>
    <ellipse cy="2.5" rx={radius} ry={radius} fill="#3a2a1c" opacity="0.22" />
    <circle r={radius} fill={edge} />
    <circle r={radius - 2} fill={face} />
    {center}
  </>
);

const seeds = (count: number, distance: number, color: string, length = 2.8) => (
  Array.from({ length: count }, (_, index) => (
    <ellipse key={index} cy={-distance} rx="1.5" ry={length} fill={color} transform={`${'rotate('}${(index * 360) / count})`} />
  ))
);

const drawings: Record<Drawing, (size: number) => ReactNode> = {
  salmon: (size) => fillet(
    size,
    '#f98f62',
    '#c95f3a', (
<path d="M-29-10q9 14 0 32M-12-18q11 18 3 42M7-19q10 17 4 41M25-16q8 13 1 33" stroke="#ffd0b4" strokeWidth="3.2" fill="none" strokeLinecap={'round'} />
    ),
  ),
  fish: (size) => fillet(
    size,
    '#f3ead9',
    '#c9b48f', (
<path d="M-29-10q9 14 0 32M-12-18q11 18 3 42M7-19q10 17 4 41M25-16q8 13 1 33" stroke="#d9c6a3" strokeWidth="2.4" fill="none" strokeLinecap={'round'} />
    ),
  ),
  shellfish: (size) => each(5, 26, size, () => (
    <>
      <path d="M-13 6A14 14 0 1 1 12 8" stroke="#d9603c" strokeWidth="11" fill="none" strokeLinecap={'round'} />
      <path d="M-13 6A14 14 0 1 1 12 8" stroke="#ff9a72" strokeWidth="7" fill="none" strokeLinecap={'round'} strokeDasharray="5 2.4" />
    </>
  )),
  chicken: (size) => fillet(size, '#ecbd78', '#b57a34', grill('#8a5423')),
  beef: (size) => fillet(size, '#96503a', '#5b2a1d', grill('#4a2016')),
  egg: (size) => each(1, 24, Math.max(1, size), () => (
    <g transform={`${'scale('}${Math.min(1.1, Math.max(0.55, size)).toFixed(3)})`}>
      <path d="M-34 2C-34-20-12-24 2-22 26-22 36-6 32 8 26 26 4 22-8 24-26 26-34 16-34 2Z" fill="#3a2a1c" opacity="0.2" transform={'translate(1 5)'} />
      <path d="M-34 2C-34-20-12-24 2-22 26-22 36-6 32 8 26 26 4 22-8 24-26 26-34 16-34 2Z" fill="#fffdf7" stroke="#e6dcc6" />
      <circle cx="1" r="12.5" fill="#f59a12" />
      <circle cx="0" cy="-1" r="11" fill="#fbb62c" />
      <ellipse cx="-4" cy="-5" rx="4" ry="2.6" fill="#ffe39a" />
    </g>
  )),
  eggWhite: (size) => each(7, 25, size, ({ tone }) => (
    <path d="M-12 2C-13-9 0-12 8-8 16-3 12 9 3 10-6 11-11 9-12 2Z" fill={tone % 2 ? '#fffdf6' : '#f7f0df'} stroke="#ddd2ba" />
  )),
  tofu: (size) => each(6, 29, size, () => (
    <>
      <rect x="-11" y="-6" width="23" height="21" rx="3" fill="#b98a48" />
      <rect x="-11" y="-10" width="22" height="19" rx="3" fill="#f7e4b9" />
      <path d="M-7-6H6M-7 4H2" stroke="#d9a75c" strokeWidth="2.6" strokeLinecap={'round'} />
    </>
  )),
  cheese: (size) => each(8, 27, size, () => (
    <>
      <rect x="-9" y="-6" width="19" height="17" rx="2.5" fill="#d9a531" />
      <rect x="-9" y="-9" width="18" height="16" rx="2.5" fill="#ffe08a" />
      <circle cx="-3" cy="-3" r="2" fill="#eebf50" />
      <circle cx="4" cy="2" r="1.5" fill="#eebf50" />
    </>
  )),
  yogurt: () => null,
  drink: () => null,
  chickpea: (size) => each(24, 32, size, () => (
    <>
      <circle r="6.4" fill="#e3b768" stroke="#a8792f" strokeWidth="0.9" />
      <path d="M-2-6Q1-2-1 3" stroke="#b98a3e" strokeWidth="1" fill="none" />
      <circle cx="-2.4" cy="-2.4" r="1.6" fill="#fdeabf" />
    </>
  )),
  bean: (size) => grains(size, '#7a3f27', 24, 30, () => (
    <>
      <ellipse rx="6.8" ry="4.4" fill="#a85d3b" stroke="#5e2c19" strokeWidth="0.9" />
      <ellipse cx="-1.6" cy="-1.4" rx="2.6" ry="1.1" fill="#d99a78" />
    </>
  )),
  rice: (size) => grains(size, '#e9e3d4', 52, 32, () => (
    <ellipse rx="5" ry="2" fill="#fffef9" stroke="#cfc6b0" strokeWidth="0.7" />
  )),
  quinoa: (size) => grains(size, '#c9a865', 60, 31, ({ tone }) => (
    <circle r="2.7" fill={tone === 0 ? '#8e4a34' : '#f2dfa9'} stroke="#ab8743" strokeWidth="0.6" />
  )),
  oat: (size) => grains(size, '#d8b777', 34, 31, () => (
    <>
      <ellipse rx="5.6" ry="3.7" fill="#efd6a4" stroke="#ae8746" strokeWidth="0.8" />
      <path d="M-4 0H4" stroke="#c39d5b" strokeWidth="0.9" />
    </>
  )),
  bread: (size) => each(2, 20, size, () => (
    <>
      <path d="M-25-8C-28-26 28-26 25-8V17Q25 21 21 21H-21Q-25 21-25 17Z" fill="#a8692c" />
      <path d="M-21-8C-23-21 23-21 21-8V15Q21 17 19 17H-19Q-21 17-21 15Z" fill="#f0cf96" />
      <path d="M-11-6h.1M4 2h.1M-6 9h.1M12-7h.1M11 10h.1" stroke="#cfa464" strokeWidth="3.4" strokeLinecap={'round'} />
    </>
  )),
  pasta: (size) => each(16, 25, size, () => (
    <path d="M-17 0C-10-14 10-14 17 0" stroke="#f0cd74" strokeWidth="4" fill="none" strokeLinecap={'round'} />
  )),
  sweetPotato: (size) => each(6, 29, size, () => slice('#9c4316', '#f0812f', 14, <ellipse cx="-2" cy="-2" rx="7" ry="6" fill="#fba663" />)),
  potato: (size) => each(6, 29, size, () => slice('#b98b3d', '#f6dd93', 14, <ellipse cx="-2" cy="-2" rx="7" ry="6" fill="#fdeebb" />)),
  broccoli: (size) => florets(size, ['#2f7a37', '#2b6f33', '#3f9446', '#7ccc70']),
  cauliflower: (size) => florets(size, ['#efe6cc', '#e6dbbb', '#fbf5e3', '#ffffff']),
  spinach: (size) => leaves(size, ['#2f7d3b', '#3d9647', '#24682f'], '#a6dc96'),
  kale: (size) => leaves(size, ['#1f5c33', '#2c7040', '#174a28'], '#8fc493'),
  lettuce: (size) => leaves(size, ['#8fc84f', '#a9db66', '#74b03c'], '#eefbd0'),
  tomato: (size) => each(4, 26, size, () => slice(
    '#b9261d',
    '#f0604c',
    16, (
<>
      <circle r="3.4" fill="#ffc9b3" />
      {seeds(5, 8.4, '#ffd98a', 3.6)}
    </>
    ),
  )),
  cucumber: (size) => each(6, 29, size, () => slice('#2f7a33', '#d6efb0', 13, seeds(6, 5, '#f7fce2'))),
  zucchini: (size) => each(6, 29, size, () => slice('#4c8a2f', '#f0f3c4', 13, seeds(8, 6.4, '#d5d78f', 2.2))),
  onion: (size) => each(4, 26, size, () => (
    <g fill="none">
      <circle r="14" stroke="#b26aa0" strokeWidth="3.4" />
      <circle r="14" stroke="#f7e6f2" strokeWidth="1.4" />
      <circle r="8.6" stroke="#d7a3c9" strokeWidth="2.6" />
      <circle r="3.8" stroke="#d7a3c9" strokeWidth="2" />
    </g>
  )),
  carrot: (size) => each(7, 28, size, () => slice('#c75a12', '#ff9440', 11, seeds(8, 4.6, '#ffc489', 2.4))),
  avocado: (size) => each(3, 25, size, ({ turn }) => (
    <g transform={`${'rotate('}${(turn % 50) - turn - 20})`}>
      <path d="M0-29C16-16 18 16 0 28-18 16-16-16 0-29Z" fill="#3c6b26" />
      <path d="M0-25C12-14 14 14 0 24-14 14-12-14 0-25Z" fill="#c4d765" />
      <path d="M0-20C8-11 10 11 0 19-10 11-8-11 0-20Z" fill="#ecf0a3" />
      <circle cy="6" r="6.4" fill="#8a5a2c" />
      <circle cx="-2" cy="4" r="2" fill="#c48e55" />
    </g>
  )),
  banana: (size) => each(7, 28, size, () => slice('#d3a63c', '#fdefb9', 12, seeds(3, 3, '#c9a24a', 2))),
  apple: (size) => each(4, 26, size, () => (
    <>
      <path d="M0-12C7-19 19-14 17-1 15 11 7 17 0 14-7 17-15 11-17-1-19-14-7-19 0-12Z" fill="#c9302c" />
      <path d="M0-9C6-15 15-11 14-1 12 9 6 13 0 11-6 13-12 9-14-1-15-11-6-15 0-9Z" fill="#fff6dc" />
      <path d="M0-12Q1-18 5-20" stroke="#6b4a22" strokeWidth="2.4" fill="none" strokeLinecap={'round'} />
      <path d="M-3.6-1V3M3.6-1V3" stroke="#6b3d1f" strokeWidth="2.8" strokeLinecap={'round'} />
    </>
  )),
  pear: (size) => each(4, 26, size, () => (
    <>
      <path d="M0-20C8-20 7-9 11-2 18 9 10 18 0 18-10 18-18 9-11-2-7-9-8-20 0-20Z" fill="#a5b53a" />
      <path d="M0-16C5-16 4-7 8-1 14 8 8 15 0 15-8 15-14 8-8-1-4-7-5-16 0-16Z" fill="#fbf6d8" />
      <path d="M0-20Q1-25 5-26" stroke="#6b4a22" strokeWidth="2.4" fill="none" strokeLinecap={'round'} />
      <path d="M-3.4 5V8M3.4 5V8" stroke="#6b4a22" strokeWidth="2.8" strokeLinecap={'round'} />
    </>
  )),
  strawberry: (size) => each(5, 27, size, () => (
    <>
      <path d="M-12-6C-7-13 7-13 12-6 13 5 5 15 0 17-5 15-13 5-12-6Z" fill="#e02f3c" />
      <path d="M-5-3h.1M4-4h.1M-1 3h.1M5 4h.1M-4 8h.1" stroke="#ffe08a" strokeWidth="2.6" strokeLinecap={'round'} />
      <path d="M-8-9Q0-17 8-9 0-5-8-9Z" fill="#3e9a45" />
    </>
  )),
  citrus: (size) => each(3, 23, size, () => slice('#7fae2e', '#f4f8cf', 15, seeds(8, 7.6, '#c6dc62', 4.4))),
  orange: (size) => each(3, 23, size, () => slice('#e0821a', '#ffe3ad', 16, seeds(8, 8, '#fba62f', 5))),
  mango: (size) => each(9, 28, size, () => (
    <>
      <rect x="-9" y="-6" width="18" height="16" rx="4" fill="#d9851c" />
      <rect x="-9" y="-9" width="18" height="15" rx="4" fill="#ffb93c" />
    </>
  )),
  grape: (size) => each(9, 27, size, () => (
    <>
      <circle r="9" fill="#5b2a5e" />
      <circle cx="-3" cy="-3" r="2.6" fill="#a673ab" />
    </>
  )),
  garlic: (size) => each(5, 22, size, () => (
    <>
      <path d="M0-13C9-5 10 11 0 12-10 11-9-5 0-13Z" fill="#d9c9ad" />
      <path d="M0-11C6-4 7 9 0 10-7 9-6-4 0-11Z" fill="#fffaf0" />
    </>
  )),
  redPepper: (size) => strips(size, '#a81f1a', '#e8402f'),
  greenPepper: (size) => strips(size, '#2f7327', '#64b246'),
  eggplant: (size) => each(5, 28, size, () => slice('#4a2359', '#f3ecc9', 14, seeds(7, 6.4, '#c9b884', 2))),
  mushroom: (size) => each(6, 27, size, () => (
    <>
      <path d="M-5 0H5L4 14H-4Z" fill="#f3e8d6" stroke="#b99f7f" strokeWidth="1" />
      <path d="M-15 2C-14-15 14-15 15 2Z" fill="#a67c52" />
      <path d="M-9-4Q-5-9 1-9" stroke="#d6b48c" strokeWidth="2" fill="none" strokeLinecap={'round'} />
    </>
  )),
  corn: (size) => grains(size, '#d99b1c', 44, 29, () => <rect x="-4" y="-4" width="8" height="8" rx="3" fill="#ffd34d" stroke="#d99b1c" strokeWidth="0.8" />),
  pea: (size) => grains(size, '#4c8a34', 36, 28, () => <circle r="5" fill="#8cc85a" stroke="#4c8a34" strokeWidth="0.8" />),
  almond: (size) => each(10, 27, size, () => (
    <>
      <path d="M-11 0C-6-8 6-8 12 0 6 8-6 8-11 0Z" fill="#9a5a2b" />
      <path d="M-7-1Q1-4 8 0M-6 2Q1 4 7 2" stroke="#cf9561" strokeWidth="1.2" fill="none" />
    </>
  )),
  cashew: (size) => each(9, 27, size, () => (
    <>
      <path d="M-9 4C-9-9 9-9 9 4" stroke="#c9a064" strokeWidth="8.4" fill="none" strokeLinecap={'round'} />
      <path d="M-9 3C-9-9 9-9 9 3" stroke="#f3dcae" strokeWidth="5.6" fill="none" strokeLinecap={'round'} />
    </>
  )),
  chocolate: (size) => each(5, 25, size, () => (
    <>
      <rect x="-10" y="-7" width="20" height="17" rx="2" fill="#3a1d10" />
      <rect x="-8" y="-7" width="16" height="12" rx="1.5" fill="#6a3a24" />
    </>
  )),
  oil: (size) => each(8, 58, Math.min(1.2, Math.max(0.8, size)), ({ tone }) => (
    <>
      <ellipse rx={2.6 + tone} ry={2 + tone * 0.8} fill="#e2ad1f" opacity="0.8" />
      <ellipse cx="-1" cy="-1" rx="1.3" ry="0.8" fill="#fff4c2" />
    </>
  )),
  honey: (size) => each(8, 54, Math.min(1.2, Math.max(0.8, size)), ({ tone }) => (
    <>
      <ellipse rx={3.4 + tone} ry={2.6 + tone * 0.8} fill="#d98a14" opacity="0.9" />
      <ellipse cx="-1.4" cy="-1.2" rx="1.5" ry="0.9" fill="#ffe0a0" />
    </>
  )),
  seed: (size) => grains(size, '#6e5d4c', 60, 25, ({ tone }) => (
    <ellipse rx="2.6" ry="1.7" fill={tone > 2 ? '#3b3029' : '#a08c76'} />
  )),
  mound: (size) => grains(size, '#cdbfa4', 26, 28, () => <circle r="4.4" fill="#e9dfc9" stroke="#b5a584" strokeWidth="0.8" />),
};

/** Part of a circle around the plate, from the top, by turns. */
function arc(from: number, to: number, radius: number): string {
  const end = Math.min(to, from + 0.9995);
  const at = (turn: number) => `${(Math.sin(turn * 2 * Math.PI) * radius).toFixed(2)} ${(-Math.cos(turn * 2 * Math.PI) * radius).toFixed(2)}`;
  return `M${at(from)}A${radius} ${radius} 0 ${end - from > 0.5 ? 1 : 0} 1 ${at(end)}`;
}

export type Ring = { eaten: number; adds: number };

/** The energy of the day around a dish: what was eaten, and what the dish adds. */
export function EnergyRing({ ring }: { ring: Ring }) {
  const eaten = Math.min(1, ring.eaten);
  const total = Math.min(1, eaten + ring.adds);
  return (
    <svg viewBox="-124 -124 248 248" aria-hidden className="absolute inset-0 size-full">
      <g fill="none" strokeWidth="7" strokeLinecap={'round'}>
        <circle r="119" className="stroke-input" />
        {total > eaten ? <path d={arc(eaten, total, 119)} className="stroke-primary-text" /> : null}
        {eaten > 0 ? <path d={arc(0, eaten, 119)} className="stroke-success" /> : null}
      </g>
    </svg>
  );
}

/**
 * A dish drawn from its foods and grams (029/FR-004). The ring is the energy of the day: what
 * was eaten, and what this dish adds, as parts of the target. The name and the numbers are in
 * text beside it, so the drawing is hidden from assistive technology.
 */
export const DishPlate = memo(({
  foods, portions = null, ring, className,
}: {
  foods: readonly PlateFood[];
  portions?: number | null;
  ring?: Ring | undefined;
  className?: string;
}) => {
  const id = useId();
  const placed = arrange(foods, portions);
  const pool = placed.find(({ drawing }) => pools.includes(drawing))?.drawing;
  const eaten = Math.min(1, ring?.eaten ?? 0);
  const total = Math.min(1, eaten + (ring?.adds ?? 0));
  return (
    <svg viewBox="-124 -124 248 248" aria-hidden className={cn('block h-auto w-full', className)}>
      <defs>
        <radialGradient id={`${id}china`} cx="0.36" cy="0.28">
          <stop stopColor="#fffdf8" />
          <stop offset="1" stopColor="#d3cbb9" />
        </radialGradient>
        <radialGradient id={`${id}well`} cx="0.5" cy="0.45">
          <stop offset="0.6" stopColor={pool === 'drink' ? '#f1dfb5' : '#f4efe4'} />
          <stop offset="1" stopColor="#ddd5c4" />
        </radialGradient>
        <clipPath id={`${id}clip`}><circle r="99" /></clipPath>
      </defs>
      {ring === undefined ? null : (
        <g fill="none" strokeWidth="9" strokeLinecap={'round'}>
          <circle r="116" className="stroke-input" />
          {total > eaten ? <path d={arc(eaten, total, 116)} className="stroke-primary-text" /> : null}
          {eaten > 0 ? <path d={arc(0, eaten, 116)} className="stroke-success" /> : null}
        </g>
      )}
      <ellipse cx="3" cy="8" rx="102" ry="100" fill="#000" opacity="0.4" />
      <circle r="102" fill={`url(#${id}china)`} />
      <circle r="83" fill={`url(#${id}well)`} stroke="#c6bda9" strokeWidth="1.4" />
      <g clipPath={`url(#${id}clip)`}>
        {pool === undefined ? null : (
          <>
            <circle r="76" fill={pool === 'drink' ? '#dfae52' : '#fffefa'} opacity={pool === 'drink' ? 0.55 : 1} />
            <path d="M-50 10Q-20-30 10-4T52-14" stroke={pool === 'drink' ? '#f6d998' : '#ebe3d2'} strokeWidth="5" fill="none" strokeLinecap={'round'} />
          </>
        )}
        {placed.map(({
          key, drawing, x, y, size,
        }) => (
          <g key={key} data-testid="dish-food" transform={`${'translate('}${x.toFixed(1)} ${y.toFixed(1)})`}>{drawings[drawing](size)}</g>
        ))}
      </g>
      <path d="M-82-47A94 94 0 0 1-31-89" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap={'round'} opacity="0.75" />
    </svg>
  );
});

/** One food alone, beside its name: a drink in a glass, oil in its bottle, honey in its jar. */
export function FoodDrawing({ food, className }: {
  food: Omit<PlateFood, 'grams'>; className?: string;
}) {
  const drawing = drawingOf(food);
  const liquid = pools.includes(drawing);
  const fill = { yogurt: '#fffaf0', drink: '#dfae52' }[drawing as string];
  return (
    <svg viewBox="-54 -54 108 108" aria-hidden className={cn('block', className)}>
      {drawing === 'oil' ? (
        <>
          <path d="M-7-30H7V-18Q17-11 17 1V38Q17 44 11 44H-11Q-17 44-17 38V1Q-17-11-7-18Z" fill="#7d8f2f" />
          <path d="M-12 2Q-12-7-4-13H4Q12-7 12 2V38H-12Z" fill="#d9b32c" />
          <rect x="-9" y="-44" width="18" height="14" rx="3" fill="#4b3621" />
          <rect x="-17" y="10" width="34" height="18" fill="#f6efd8" />
          <ellipse cy="19" rx="5" ry="6.5" fill="#6f8b2b" />
        </>
      ) : null}
      {drawing === 'honey' ? (
        <>
          <rect x="-24" y="-22" width="48" height="62" rx="9" fill="#b86f0c" />
          <rect x="-19" y="-12" width="38" height="47" rx="6" fill="#eda32a" />
          <rect x="-26" y="-38" width="52" height="16" rx="4" fill="#4b3621" />
          <path d="M-9 4 0-1 9 4V14L0 19-9 14Z" fill="#fff1c9" stroke="#b86f0c" strokeWidth="2" />
        </>
      ) : null}
      {liquid ? (
        <>
          <path d="M-26-34H26L19 38Q18 42 14 42H-14Q-18 42-19 38Z" fill="#c9d8ef" opacity="0.5" />
          <path d="M-22-12H22L17 36Q16 39 13 39H-13Q-16 39-17 36Z" fill={fill} />
          <path d="M-18-28-14 28" stroke="#fff" strokeWidth="4" strokeLinecap={'round'} opacity="0.7" />
        </>
      ) : null}
      {liquid || drops.includes(drawing) ? null : <g transform={'scale(1.12)'}>{drawings[drawing](1)}</g>}
    </svg>
  );
}
