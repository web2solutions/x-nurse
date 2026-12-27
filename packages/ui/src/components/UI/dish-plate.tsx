import { memo, useId, type ReactNode } from 'react';
import type { PlateFood } from '@x-nurse/contracts';
import { cn } from '../../cn';
import type {
  EggShape, GardenShape, OrganShape, SeaShape,
} from '../../plate-layout';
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

/** One organ in the middle of its place, in the size of its grams. */
const organ = (draw: ReactNode) => (size: number) => <g transform={`scale(${size.toFixed(3)})`}>{draw}</g>;

/** The organs, in the colors they have once cooked. */
const organs: Record<OrganShape, (size: number) => ReactNode> = {
  liver: organ(<>
    <path d="M-46 4C-46-20-14-28 8-20 18-24 44-16 47-6 38 4 24 6 14 12 4 26-44 28-46 4Z" fill="#6b4430" stroke="#43281b" strokeWidth="1.5" />
    <path d="M12 12C10 2 26-4 36 2 40 12 20 22 12 12Z" fill="#7d533d" stroke="#43281b" strokeWidth="1.2" />
    <path d="M-34-6q16-12 34-9" stroke="#a57a62" strokeWidth="3" fill="none" strokeLinecap="round" />
  </>),
  heart: organ(<>
    <path d="M-32-24h13v20h-13ZM-36 2h14v12h-14Z" fill="#c08f74" stroke="#7b513c" strokeWidth="1.2" />
    <path d="M-26-16C-14-32 18-28 42 6 20 26-14 32-26 16Z" fill="#744a35" stroke="#43281b" strokeWidth="1.5" />
    <path d="M-20-14q18 0 26 14t24 6M-20 10q14-6 24 4" stroke="#d9bd86" strokeWidth="3.4" fill="none" strokeLinecap="round" />
  </>),
  hearts: (size) => organ([-15, 15].map((y) => (
    <g key={y} transform={`translate(0 ${y})`}>
      <path d="M-50 0H50" stroke="#d8b27c" strokeWidth="2.6" strokeLinecap="round" />
      {[-30, -10, 10, 30].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M-9-7Q0-15 9-7 9 5 0 13-9 5-9-7Z" fill="#6b4430" stroke="#43281b" />
          <path d="M-7-7Q0-12 7-7" stroke="#d9bd86" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </g>
      ))}
    </g>
  )))(size),
  kidney: organ(<>
    <path d="M-44 8C-52-18-12-24-6 0-4 14-16 16-20 6-24-2-30 4-30 10-32 20-42 18-44 8Z" fill="#6d4633" stroke="#43281b" strokeWidth="1.4" />
    <path d="M6 10C-2-16 38-22 44 2 46 16 34 18 30 8 26 0 20 6 20 12 18 22 8 20 6 10Z" fill="#8a5a44" stroke="#43281b" strokeWidth="1.4" />
    <path d="M13 6C12-6 32-10 37 2" stroke="#ecd6ac" strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray="1 6" />
  </>),
  tongue: organ(<>
    <path d="M-46-2C-46-22-24-24-6-18 18-14 48-8 48 2 46 12 14 18-8 20-30 24-46 18-46-2Z" fill="#b98a76" stroke="#7b513c" strokeWidth="1.5" />
    <path d="M-34 0Q4-6 40 2" stroke="#8f6350" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <path d="M-28-10H20M-24 10H16" stroke="#dcbca8" strokeWidth="2.4" strokeDasharray="0.5 6" strokeLinecap="round" />
  </>),
  tripe: organ(<>
    <path d="M-44-12Q-22-28 0-14T44-14Q40 4 46 16 22 28 0 16T-42 20Q-38 4-44-12Z" fill="#d2b27a" stroke="#8f7040" strokeWidth="1.5" />
    {[-10, 0, 10].flatMap((y, row) => [-32, -20, -8, 4, 16, 28].map((x) => (
      <path key={`${x}:${y}`} d="M-5-3 0-6 5-3V3L0 6-5 3Z" transform={`translate(${x + (row % 2) * 6} ${y})`} fill="#c49f62" stroke="#efdcb0" strokeWidth="1.6" />
    )))}
  </>),
  brain: organ(<>
    <path d="M-38 0C-42-22-14-30 0-24 14-30 42-22 38 0 42 20 14 28 0 22-14 28-42 20-38 0Z" fill="#dcb68c" stroke="#9c7448" strokeWidth="1.5" />
    <path d="M0-23Q-4 0 0 21M-30-8q8-8 12 0t12-2M-30 6q8 8 12 0t12 4M8-10q6-8 12 0t12 0M8 8q6-6 12 0t12-4M-18-20q4 6 10 4M10-20q4 6 12 4" stroke="#a9804f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </>),
  gizzard: (size) => each(4, 28, size, () => <g>
    <ellipse cx="-7" rx="8" ry="12" fill="#6b4538" stroke="#43281b" />
    <ellipse cx="7" rx="8" ry="12" fill="#6b4538" stroke="#43281b" />
    <ellipse rx="5" ry="8" fill="#c3a48c" />
  </g>),
  lung: organ(<>
    <path d="M0-30V-8M0-8-14 2M0-8 14 2" stroke="#d9bd9c" strokeWidth="7" fill="none" strokeLinecap="round" />
    <path d="M-10-16C-30-22-42 8-38 24-26 32-8 24-8 12ZM10-16C30-22 42 8 38 24 26 32 8 24 8 12Z" fill="#b98b78" stroke="#7b513c" strokeWidth="1.5" />
    <path d="M-28 0v.1M-20 10v.1M-30 14v.1M-18-4v.1M28 0v.1M20 10v.1M30 14v.1M18-4v.1" stroke="#8f6350" strokeWidth="3" strokeLinecap="round" />
  </>),
  spleen: organ(<>
    <path d="M-48 4C-40-18 30-22 48-6 44 10-34 24-48 4Z" fill="#553640" stroke="#301c24" strokeWidth="1.5" />
    <path d="M-34 2Q2-10 36-6" stroke="#d9bd86" strokeWidth="3" fill="none" strokeLinecap="round" />
  </>),
  sweetbread: (size) => each(9, 32, size, ({ tone }) => (
    <ellipse rx="13" ry="10" fill={tone > 2 ? '#dfb27a' : '#d3a268'} stroke="#9c7040" strokeWidth="1.2" />
  )),
  ear: organ(<>
    <path d="M-34 14C-40-16-6-30 46-22 34 4 10 28-20 26-28 26-32 22-34 14Z" fill="#cf9a6c" stroke="#8a5c38" strokeWidth="1.5" />
    <path d="M-22 12C-26-8 2-18 32-16 22 4 4 18-12 18-18 18-21 16-22 12Z" fill="#b97c55" />
  </>),
  trotter: organ(<>
    <path d="M-46-12Q-20-20 8-13 28-14 34-4V8Q24 16 8 13-20 20-46 12Z" fill="#cf9468" stroke="#8a5c38" strokeWidth="1.5" />
    <path d="M30-12Q46-12 48-3L30-1ZM30 12Q46 12 48 3L30 1ZM2 13q10 2 12 10-10 2-14-4Z" fill="#5a4434" />
    <ellipse cx="-46" rx="4" ry="12" fill="#8f5a45" />
    <ellipse cx="-46" rx="2.4" ry="5" fill="#fbf1de" />
  </>),
  birdFoot: organ(<>
    <path d="M-44 6 0 0M0 0 32-22M0 0 40 2M0 0 28 24M0 0-10-16" stroke="#8f5f22" strokeWidth="11" fill="none" strokeLinecap="round" />
    <path d="M-44 6 0 0M0 0 32-22M0 0 40 2M0 0 28 24M0 0-10-16" stroke="#cf8f3c" strokeWidth="8.5" fill="none" strokeLinecap="round" />
    <path d="M34-24 44-30M43 2 53 3M31 26 39 33" stroke="#5a4434" strokeWidth="4" strokeLinecap="round" />
  </>),
  drumstick: (size) => each(2, 26, size, () => <g transform="scale(0.85)">
    <path d="M16 0H34" stroke="#efe0c2" strokeWidth="6" strokeLinecap="round" />
    <path d="M34-4v8" stroke="#efe0c2" strokeWidth="8" strokeLinecap="round" />
    <path d="M-34 0C-34-18-12-22 2-10L22-4V4L2 10C-12 22-34 18-34 0Z" fill="#b97836" stroke="#74451a" strokeWidth="1.5" />
    <path d="M-26-4q6-9 18-6" stroke="#dba35f" strokeWidth="3" fill="none" strokeLinecap="round" />
  </g>),
  wing: (size) => each(2, 26, size, () => <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M-24 12 0-10 22 6 34-2" stroke="#74451a" strokeWidth="16" />
    <path d="M-24 12 0-10 22 6 34-2" stroke="#bd7c38" strokeWidth="13" />
    <path d="M-22 8-4-9" stroke="#dba35f" strokeWidth="3" />
  </g>),
  ribs: organ(<>
    <path d="M-36-26V26M-21-26V26M-7-26V26M7-26V26M21-26V26M36-26V26" stroke="#efe0c2" strokeWidth="6" strokeLinecap="round" />
    <path d="M-46-18Q0-24 46-18V18Q0 24-46 18Z" fill="#7a4327" stroke="#43230f" strokeWidth="1.5" />
    <path d="M-28-16V16M-14-17V17M0-18V18M14-17V17M28-16V16" stroke="#532a14" strokeWidth="2.6" strokeLinecap="round" />
  </>),
};

/** Two halves of an open shell with the meat between them. */
const openShell = (shell: string, inside: string, meat: string) => <g>
  <path d="M-13-2C-16-18 16-18 13-2Z" fill={shell} stroke="#2b211a" />
  <path d="M-15 0C-16 18 16 18 15 0 8-5-8-5-15 0Z" fill={shell} stroke="#2b211a" />
  <path d="M-12 1C-12 14 12 14 12 1 6-3-6-3-12 1Z" fill={inside} />
  <ellipse cy="5" rx="8" ry="5" fill={meat} />
</g>;

const lobsterBody = <>
  <path d="M8 10 4 22M16 10 14 22M24 9 24 21M8-10 4-22M16-10 14-22M24-9 24-21" stroke="#a8321d" strokeWidth="2.6" strokeLinecap="round" />
  <path d="M-34 0-48-12-44 0-48 12Z" fill="#c9432a" stroke="#7d2212" />
  <path d="M-36-6Q-14-12 2-10V10Q-14 12-36 6Z" fill="#c9432a" stroke="#7d2212" strokeWidth="1.4" />
  <path d="M-28-8v16M-20-9v18M-12-10v20M-4-10v20" stroke="#7d2212" strokeWidth="1.6" />
  <path d="M0-11Q22-14 34 0 22 14 0 11Z" fill="#d9532f" stroke="#7d2212" strokeWidth="1.4" />
  <circle cx="27" cy="-4" r="1.8" fill="#17100d" />
  <circle cx="27" cy="4" r="1.8" fill="#17100d" />
</>;

/** What comes from the sea and is not a fish, cooked or on the shell. */
const seafood: Record<SeaShape, (size: number) => ReactNode> = {
  oyster: (size) => each(3, 28, size, () => <g>
    <path d="M-20 2C-22-12-6-15 4-13 16-13 24-4 20 5 16 14 4 13-4 13-14 14-19 10-20 2Z" fill="#7d7566" stroke="#4c463b" strokeWidth="1.4" />
    <path d="M-16 1C-16-9-4-11 4-10 14-9 19-3 16 4 12 10 4 9-3 10-12 10-15 7-16 1Z" fill="#ece8df" />
    <path d="M-11 1C-11-6-2-7 5-6 12-5 14-1 12 3 8 7 2 6-3 7-9 7-11 5-11 1Z" fill="#bfae8c" stroke="#5b5348" strokeWidth="2" />
    <ellipse cx="-3" rx="3.4" ry="2.6" fill="#efe6d2" />
  </g>),
  mussel: (size) => each(5, 32, size, () => openShell('#26304a', '#c9cdd8', '#e08a3a')),
  clam: (size) => each(5, 32, size, () => openShell('#c2a57e', '#f3ece0', '#e6c79a')),
  scallop: (size) => each(5, 28, size, () => <g>
    <circle r="12" fill="#f0dfba" stroke="#b99a64" strokeWidth="1.4" />
    <circle r="9" fill="#c07f3c" />
    <path d="M-5-3q5-5 10 0" stroke="#e0a766" strokeWidth="2" fill="none" strokeLinecap="round" />
  </g>),
  abalone: organ(<>
    <ellipse rx="44" ry="30" fill="#8b5a48" stroke="#543226" strokeWidth="1.5" />
    <ellipse rx="39" ry="25" fill="#a9d3cf" />
    <ellipse cy="-2" rx="30" ry="17" fill="#6d5a44" />
    <ellipse cy="-3" rx="26" ry="13" fill="#dcbd88" />
    <path d="M-24 18h.1M-12 21h.1M0 22h.1M12 21h.1M24 18h.1" stroke="#4a3f38" strokeWidth="4" strokeLinecap="round" />
  </>),
  whelk: (size) => each(3, 28, size, () => <g>
    <path d="M20 0C10-6-2-15-14-13-24-10-24 10-14 13-2 15 10 6 20 0Z" fill="#c79a63" stroke="#7a5230" strokeWidth="1.5" />
    <path d="M-6-13Q0 0-6 13M4-9Q8 0 4 9M12-5Q14 0 12 5" stroke="#7a5230" strokeWidth="1.6" fill="none" />
    <ellipse cx="-14" cy="3" rx="5" ry="7" fill="#e3b98a" />
  </g>),
  shrimp: (size) => each(4, 28, size, () => (
    <>
      <path d="M-13 8A15 15 0 1 1 13 9" stroke="#b34a2a" strokeWidth="12" fill="none" strokeLinecap="round" />
      <path d="M-13 8A15 15 0 1 1 13 9" stroke="#f6c3a4" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d="M-13 8A15 15 0 1 1 13 9" stroke="#e56f45" strokeWidth="9" fill="none" strokeDasharray="3 6" />
      <path d="M12 10 6 20 13 17 20 20Z" fill="#cf4526" />
    </>
  )),
  crab: organ(<>
    <path d="M-22-6-42-20M-24 2-46-4M-22 10-44 14M-16 16-34 28M22-6 42-20M24 2 46-4M22 10 44 14M16 16 34 28" stroke="#a8321d" strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M-20-14-26-26M20-14 26-26" stroke="#c9432a" strokeWidth="6" strokeLinecap="round" />
    <path d="M-34-32C-34-44-20-44-18-32L-24-36-26-26C-32-24-34-28-34-32ZM34-32C34-44 20-44 18-32L24-36 26-26C32-24 34-28 34-32Z" fill="#c9432a" stroke="#7d2212" strokeWidth="1.4" />
    <path d="M-28 0C-28-18-12-20 0-20 12-20 28-18 28 0 24 18 10 20 0 20-10 20-24 18-28 0Z" fill="#d9532f" stroke="#7d2212" strokeWidth="1.5" />
    <circle cx="-6" cy="-17" r="2.4" fill="#17100d" />
    <circle cx="6" cy="-17" r="2.4" fill="#17100d" />
  </>),
  lobster: organ(<>
    <path d="M28-8Q34-18 38-20M28 8Q34 18 38 20" stroke="#c9432a" strokeWidth="5" fill="none" strokeLinecap="round" />
    <path d="M34-22C34-34 50-34 52-24L44-26 50-18C44-14 36-16 34-22ZM34 22C34 34 50 34 52 24L44 26 50 18C44 14 36 16 34 22Z" fill="#c9432a" stroke="#7d2212" strokeWidth="1.4" />
    {lobsterBody}
  </>),
  spinyLobster: organ(<>
    <path d="M30-5Q46-10 40-32M30 5Q46 10 40 32" stroke="#a8321d" strokeWidth="3.6" fill="none" strokeLinecap="round" />
    {lobsterBody}
  </>),
  squid: (size) => each(7, 32, size, () => <g fill="none">
    <circle r="9" stroke="#9c6c2c" strokeWidth="7.4" />
    <circle r="9" stroke="#dba95c" strokeWidth="5" />
  </g>),
  cuttlefish: organ(<>
    <path d="M26 0 46-12M26 0 50-5M26 0 51 3M26 0 46 12" stroke="#b88d62" strokeWidth="4.4" strokeLinecap="round" />
    <ellipse cx="-8" rx="38" ry="24" fill="#d8bd94" stroke="#9c7c50" strokeWidth="1.4" strokeDasharray="7 2" />
    <ellipse cx="-6" rx="34" ry="17" fill="#ecd9b8" />
    <path d="M-28-10-20 11M-14-15-6 15M0-16 8 15M14-13 20 9" stroke="#7a4a22" strokeWidth="3" strokeLinecap="round" />
  </>),
  octopus: (size) => organ([-20, 0, 20].map((y) => (
    <g key={y} transform={`translate(0 ${y})`} fill="none" strokeLinecap="round">
      <path d="M-42 2Q0 16 28 4 42-6 30-10 22-10 24-4" stroke="#5c2a26" strokeWidth="12" />
      <path d="M-42 2Q0 16 28 4 42-6 30-10 22-10 24-4" stroke="#8f4a42" strokeWidth="9.5" />
      <path d="M-42 5Q0 18 28 7" stroke="#ecc9b0" strokeWidth="4" strokeDasharray="0.1 6" />
    </g>
  )))(size),
};

/** One long piece under another. */
const rows = (places: readonly number[], draw: ReactNode) => (size: number) => (
  <g transform={`scale(${size.toFixed(3)}) rotate(-12)`}>
    {places.map((y) => <g key={y} transform={`translate(0 ${y})`}>{draw}</g>)}
  </g>
);

const olives = (
  skin: string,
  light: string,
  middle: string,
) => (size: number) => each(9, 28, size, () => (
  <g>
    <ellipse rx="9.5" ry="7.5" fill={skin} />
    <ellipse cx="-3" cy="-3" rx="3" ry="1.8" fill={light} />
    <circle cx="6" r="2.4" fill={middle} />
  </g>
));

/** What grows, or is baked, and has a form that no other food has. */
const garden: Record<GardenShape, (size: number) => ReactNode> = {
  asparagus: rows([-20, -10, 0, 10, 20], <>
    <path d="M-42 0H34" stroke="#4f7030" strokeWidth="8" strokeLinecap="round" />
    <path d="M-42 0H34" stroke="#7fa650" strokeWidth="5.6" strokeLinecap="round" />
    <path d="M26-4.5Q40-5 48 0 40 5 26 4.5Z" fill="#557f3a" />
    <path d="M-20-2-14 2M4-2 10 2" stroke="#4f7030" strokeWidth="2" strokeLinecap="round" />
  </>),
  okra: rows([-20, -7, 6, 19], <>
    <path d="M-34-4Q0-10 40 0 0 10-34 5Z" fill="#6f9c3f" stroke="#466624" strokeWidth="1.2" />
    <path d="M-30 0Q4-3 34 0" stroke="#9cc268" strokeWidth="1.6" fill="none" />
    <path d="M-33-4-42-2V3L-33 5Z" fill="#8aa85a" />
  </>),
  sprout: (size) => each(7, 28, size, () => <g>
    <circle r="11" fill="#8fb257" stroke="#55752c" strokeWidth="1.2" />
    <path d="M0-10Q-9 0 0 10M0-10Q9 0 0 10M0-10V10" stroke="#c9dc9a" strokeWidth="1.4" fill="none" />
  </g>),
  celery: rows([-18, -6, 6, 18], <>
    <path d="M-40 0H40" stroke="#86a84e" strokeWidth="10.5" strokeLinecap="round" />
    <path d="M-40 0H40" stroke="#b3cf7c" strokeWidth="8" strokeLinecap="round" />
    <path d="M-38-2H38M-38 1.5H38" stroke="#dbeab8" strokeWidth="1.2" />
  </>),
  radish: (size) => each(7, 28, size, () => slice('#c9264d', '#fdf3f1', 11, <circle r="4" fill="#f7dfe2" />)),
  pistachio: (size) => each(11, 28, size, () => <g>
    <ellipse rx="10" ry="6.5" fill="#dcc49a" stroke="#a88a58" />
    <path d="M-8 0Q1-5 10 0 1 5-8 0Z" fill="#8fae4a" />
  </g>),
  walnut: (size) => each(7, 28, size, () => <g>
    <path d="M-13 0C-14-9-6-10 0-9 7-11 14-8 13 0 14 9 7 10 0 9-6 11-14 8-13 0Z" fill="#b98549" stroke="#75491d" strokeWidth="1.2" />
    <path d="M-11 0H11M-7-6q3 4 0 5M0-7q3 4 0 6M7-6q-3 4 0 5M-6 6q3-3 0-5M1 7q-3-4 0-6M7 6q-3-3 0-5" stroke="#75491d" strokeWidth="1.4" fill="none" strokeLinecap="round" />
  </g>),
  peanut: (size) => each(14, 28, size, () => <g>
    <ellipse rx="7.5" ry="5" fill="#d9ad6c" stroke="#a2743a" />
    <path d="M-6 0H6" stroke="#a2743a" />
  </g>),
  cheeseBread: (size) => each(5, 28, size, () => <g>
    <circle r="15" fill="#e6b765" stroke="#ad7a30" strokeWidth="1.4" />
    <path d="M-8-6Q-2-12 5-9" stroke="#f8dc9f" strokeWidth="3" fill="none" strokeLinecap="round" />
    <path d="M-5 5h.1M5 2h.1M1 9h.1" stroke="#b98335" strokeWidth="3" strokeLinecap="round" />
  </g>),
  roll: organ(<>
    <path d="M-44 0C-40-24 40-24 44 0 40 24-40 24-44 0Z" fill="#cf8f42" stroke="#8a5620" strokeWidth="1.5" />
    <path d="M-30-1Q0-9 30-1 0 7-30-1Z" fill="#f3ddb0" />
  </>),
  flatbread: organ(<>
    <circle cx="-6" cy="-4" r="32" fill="#e6cf9f" stroke="#b08c50" strokeWidth="1.4" />
    <circle cx="6" cy="5" r="32" fill="#efdcb4" stroke="#b08c50" strokeWidth="1.4" />
    <path d="M-10-4h.1M8 14h.1M18-6h.1M-4 20h.1M2-14h.1" stroke="#b98a4c" strokeWidth="7" strokeLinecap="round" />
  </>),
  pineapple: (size) => each(3, 24, size, () => <g>
    <circle r="13" fill="none" stroke="#c99a1f" strokeWidth="13" />
    <circle r="13" fill="none" stroke="#f6cf45" strokeWidth="10.5" />
    <circle r="13" fill="none" stroke="#fbe58c" strokeWidth="7" strokeDasharray="1.4 5" />
  </g>),
  fig: (size) => each(4, 27, size, () => <g>
    <path d="M0-18C6-12 15-5 14 5 12 15-12 15-14 5-15-5-6-12 0-18Z" fill="#5a3158" />
    <path d="M0-12C5-8 11-3 10 5 8 11-8 11-10 5-11-3-5-8 0-12Z" fill="#f0dcb8" />
    <ellipse cy="3" rx="7.5" ry="6.5" fill="#b8394a" />
    <path d="M-3 1h.1M2 0h.1M0 5h.1M4 4h.1M-4 5h.1" stroke="#f3d489" strokeWidth="1.8" strokeLinecap="round" />
  </g>),
  guava: (size) => each(4, 27, size, () => slice('#b9c65a', '#f2828a', 15, <>
    <circle r="8" fill="#e2505f" />
    {seeds(8, 5, '#f3dfae', 1.5)}
  </>)),
  olive: olives('#2a1b28', '#77606f', '#5b3f4c'),
  greenOlive: olives('#8c9a3a', '#c8d27c', '#cf4a2c'),
  popcorn: (size) => each(18, 32, size, () => <g>
    <path d="M-7 1C-10-5-3-9 0-6 4-10 10-5 7 0 11 5 4 9 1 6-3 10-10 7-7 1Z" fill="#fdf6df" stroke="#d8c48c" />
    <circle r="2.2" fill="#d9952f" />
  </g>),
  jelly: (size) => each(6, 28, size, () => <g>
    <rect x="-10" y="-8" width="21" height="19" rx="3" fill="#a3152c" />
    <rect x="-10" y="-10" width="20" height="17" rx="3" fill="#e0344e" />
    <path d="M-6-6H3" stroke="#ff9daa" strokeWidth="2.4" strokeLinecap="round" />
  </g>),
};

const beans = (
  base: string,
  skin: string,
  edge: string,
  light: string,
) => (size: number) => grains(size, base, 24, 30, () => (
  <>
    <ellipse rx="6.8" ry="4.4" fill={skin} stroke={edge} strokeWidth="0.9" />
    <ellipse cx="-1.6" cy="-1.4" rx="2.6" ry="1.1" fill={light} />
  </>
));

const cubes = (
  count: number,
  side: string,
  top: string,
) => (size: number) => each(count, 28, size, () => (
  <>
    <rect x="-9" y="-6" width="18" height="16" rx="3" fill={side} />
    <rect x="-9" y="-9" width="18" height="15" rx="3" fill={top} />
  </>
));

const eggShell = 'M-15 0C-15-13 4-13 13-7 19-3 19 3 13 7 4 13-15 13-15 0Z';

/** Half of a boiled egg, from above. */
const eggHalf = (middle: string) => <>
  <path d={eggShell} fill="#fffaf0" stroke="#d6cab0" strokeWidth="1.2" />
  <circle cx="-2" r="7.4" fill={middle} />
</>;

/** The eggs that are not the fried egg of a hen. */
const eggs: Record<EggShape, (size: number) => ReactNode> = {
  eggWhite: (size) => each(3, 26, size, () => eggHalf('#e4dac3')),
  yolk: (size) => each(3, 26, size, () => <>
    <circle r="14" fill="#ee9216" />
    <circle cy="-1" r="12" fill="#fbb02c" />
    <ellipse cx="-4" cy="-5" rx="4" ry="2.6" fill="#ffe39a" />
  </>),
  quailEgg: (size) => each(5, 28, size, ({ tone }) => <g transform="scale(0.72)">
    {tone > 2 ? eggHalf('#f3b63a') : <>
      <path d={eggShell} fill="#e9dcc0" stroke="#a8946c" strokeWidth="1.2" />
      <path d="M-8-4h.1M-3 5h.1M3-5h.1M8 2h.1M-10 3h.1M2 1h.1M11-2h.1" stroke="#4b3324" strokeWidth="4" strokeLinecap="round" />
    </>}
  </g>),
  duckEgg: (size) => organ(<>
    <g transform="translate(-17 -9) scale(1.35)"><path d={eggShell} fill="#cfe0dc" stroke="#8fa8a3" strokeWidth="1.2" /></g>
    <g transform="translate(18 12) scale(1.35)">{eggHalf('#ee7a14')}</g>
  </>)(size),
};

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
  scoop: (size) => (
    <g transform={`scale(${size.toFixed(3)})`}>
      <ellipse cx="-6" cy="12" rx="36" ry="22" fill="#f4dfb4" />
      <path d="M14-6 44-20" stroke="#2f6fed" strokeWidth="9" strokeLinecap="round" />
      <path d="M-30-6H18L12 20Q10 24 4 24H-16Q-22 24-24 20Z" fill="#2f6fed" />
      <ellipse cx="-6" cy="-6" rx="24" ry="10" fill="#1f55c0" />
      <path d="M-28-7Q-6-30 16-7-6 4-28-7Z" fill="#fbecc9" />
    </g>
  ),
  sausage: (size) => [-20, 0, 20].map((y) => (
    <g key={y} transform={`scale(${size.toFixed(3)}) translate(0 ${y})`}>
      <path d="M-30 0H30" stroke="#7d2e19" strokeWidth="17" strokeLinecap="round" />
      <path d="M-30-1H30" stroke="#b9522f" strokeWidth="13" strokeLinecap="round" />
      <path d="M-20-6-14 5M-4-6 2 5M12-6 18 5" stroke="#5e2313" strokeWidth="2.6" strokeLinecap="round" />
    </g>
  )),
  coldCut: (size) => each(6, 29, size, () => slice('#8e2f33', '#cf7b76', 17, seeds(7, 9, '#f3d9cd', 1.6))),
  bacon: (size) => [-22, 0, 22].map((y) => (
    <g key={y} transform={`scale(${size.toFixed(3)}) translate(0 ${y})`} fill="none" strokeLinecap="round">
      <path d="M-42 0q10-8 21 0t21 0 21 0 21 0" stroke="#8f2f22" strokeWidth="17" />
      <path d="M-42-3q10-8 21 0t21 0 21 0 21 0M-42 4q10-8 21 0t21 0 21 0 21 0" stroke="#f3d3b4" strokeWidth="3.2" />
    </g>
  )),
  mince: (size) => grains(size, '#74391f', 46, 32, ({ tone }) => <circle r="4.6" fill={tone > 2 ? '#8a4a30' : '#a2603f'} stroke="#5f2d18" strokeWidth="0.7" />),
  ...eggs,
  ...garden,
  ...organs,
  ...seafood,
  blackBean: beans('#191317', '#32272e', '#0e0a0c', '#75656e'),
  whiteBean: beans('#dccba4', '#f4e9cd', '#b9a478', '#fffdf6'),
  paleBean: beans('#a07045', '#c99a6c', '#80552f', '#ecd0ac'),
  lentil: (size) => grains(size, '#6b5028', 50, 30, () => <ellipse rx="4.4" ry="3.6" fill="#9b7a48" stroke="#5b421f" strokeWidth="0.8" />),
  soy: (size) => grains(size, '#b99a58', 34, 30, () => <ellipse rx="5.4" ry="4.8" fill="#e8cf94" stroke="#a98a4a" strokeWidth="0.8" />),
  hazelnut: (size) => each(12, 28, size, () => (
    <>
      <circle r="8" fill="#d0a164" stroke="#8f6530" />
      <circle cx="-2.4" cy="-2.6" r="2.2" fill="#f0d5a6" />
    </>
  )),
  whiteCheese: cubes(9, '#d8ccab', '#fdf8ea'),
  papaya: cubes(9, '#c9541c', '#f6883f'),
  plum: (size) => each(5, 27, size, () => (
    <>
      <circle r="13" fill="#5a1f3a" />
      <path d="M0-12Q5 0 0 12" stroke="#3b1024" strokeWidth="1.6" fill="none" />
      <circle cx="-5" cy="-5" r="3" fill="#a5678a" />
    </>
  )),
  purpleCabbage: (size) => leaves(size, ['#6a2f6e', '#7d3f82', '#542258'], '#e3c6e5'),
  seaweed: (size) => leaves(size, ['#1f3a2a', '#2a4a35', '#15291d'], '#5f8a70'),
  vanillaCake: (size) => (
    <g transform={`scale(${size.toFixed(3)})`}>
      <path d="M-36 6 34-14V14L-36 32Z" fill="#eec97e" />
      <path d="M-36 17 34-2V3L-36 22Z" fill="#fff3dc" />
      <path d="M-36 6 10-28Q30-26 34-14Z" fill="#fdf0d2" />
    </g>
  ),
  candy: (size) => each(6, 28, size, ({ tone }) => (
    <g fill={['#e24a5a', '#f2a81d', '#3fa66b'][tone % 3]}>
      <path d="M-7 0-17-7V7ZM7 0 17-7V7Z" opacity="0.8" />
      <circle r="9" />
      <circle cx="-3" cy="-3" r="2.2" fill="#fff" opacity="0.6" />
    </g>
  )),
  cake: (size) => (
    <g transform={`scale(${size.toFixed(3)})`}>
      <path d="M-36 6 34-14V14L-36 32Z" fill="#5a3220" />
      <path d="M-36 17 34-2V3L-36 22Z" fill="#8a5a3c" />
      <path d="M-36 6 10-28Q30-26 34-14Z" fill="#3d1f12" />
    </g>
  ),
  pudding: (size) => (
    <g transform={`scale(${size.toFixed(3)})`}>
      <ellipse cy="20" rx="42" ry="16" fill="#8a4310" />
      <path d="M-23-14H23L32 18Q0 30-32 18Z" fill="#f0c36a" />
      <ellipse cy="-14" rx="23" ry="9" fill="#9a4d14" />
    </g>
  ),
  watermelon: (size) => (
    <g transform={`scale(${size.toFixed(3)})`}>
      <path d="M-40-10A40 40 0 0 0 40-10Z" fill="#2f7d3a" />
      <path d="M-36-10A36 36 0 0 0 36-10Z" fill="#dff0c4" />
      <path d="M-32-10A32 32 0 0 0 32-10Z" fill="#e8434a" />
      <path d="M-14-2v4M0 0v5M14-2v4M-7 9v4M7 9v4" stroke="#24120c" strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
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
          <g
            key={key}
            data-testid="dish-food"
            data-drawing={drawing}
            transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
          >
            {drawings[drawing](size)}
          </g>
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
