import type { ReactNode } from 'react';
import { siteSay } from '../lib/site-say';
import { requestLocale } from '../lib/site-request-locale';

/**
 * Illustrations of the home page (005/FR-027): one emblem and one scene per role.
 * Inline SVG on the theme tokens, in the line style of `illustrations.tsx`. The color of a role
 * comes from `currentColor`. Every drawing is decorative and conceptual: it shows no
 * person, no dose, and no figure that could be read as someone's record. The `catalog-*`
 * classes draw once and show the finished figure under reduced motion (AC-027.4).
 */

export type RoleKey = 'nutrition' | 'training' | 'compounds' | 'performance';

/** The compounds have an art of their own in `compound-art.tsx`. */
type EmblemKey = Exclude<RoleKey, 'compounds'>;

type ArtProps = { className?: string };

const line = { stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const tint = { fill: 'currentColor', fillOpacity: 0.14 } as const;
const solid = { fill: 'currentColor', fillOpacity: 0.32 } as const;

function Drawn({ d, delay = 0, width = 2.5 }: { d: string; delay?: number; width?: number }) {
  return (
    <path d={d} pathLength={1} className="catalog-draw" strokeWidth={width} style={{ animationDelay: `${delay}s` }} {...line} strokeLinecap="butt" />
  );
}

function Emblem({ role, className, children }: ArtProps & {
  role: EmblemKey; children: ReactNode;
}) {
  return (
    <svg viewBox="0 0 220 140" fill="none" aria-hidden className={className} data-role-emblem={role}>
      {children}
    </svg>
  );
}

/** A plate split in three macro arcs, with a fork and a knife. */
function NutritionEmblem({ className }: ArtProps) {
  return (
    <Emblem role="nutrition" className={className}>
      <circle cx="110" cy="70" r="50" className="fill-elevated" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" />
      <g strokeWidth="9" stroke="currentColor">
        <path d="M110 30a40 40 0 0 1 36.5 56" />
        <path d="M140 96.5a40 40 0 0 1-62-2" strokeOpacity=".6" />
        <path d="M72 83a40 40 0 0 1 28-51.5" strokeOpacity=".3" />
      </g>
      <path d="M110 88c-13-8-15-23 0-36 15 13 13 28 0 36Z" {...solid} {...line} strokeWidth="2" />
      <path d="M110 92V64" {...line} strokeWidth="2" />
      <path d="M34 34v22a8 8 0 0 0 16 0V34M42 34v74" {...line} strokeWidth="3" />
      <path d="M180 108V34c10 6 13 24 8 40h-8" {...tint} {...line} strokeWidth="3" />
    </Emblem>
  );
}

/** A loaded barbell. */
function TrainingEmblem({ className }: ArtProps) {
  return (
    <Emblem role="training" className={className}>
      <path d="M18 70h184" {...line} strokeWidth="5" />
      <g {...line} strokeWidth="2.5">
        <rect x="46" y="26" width="18" height="88" rx="6" {...solid} />
        <rect x="156" y="26" width="18" height="88" rx="6" {...solid} />
        <rect x="30" y="42" width="13" height="56" rx="5" {...tint} />
        <rect x="177" y="42" width="13" height="56" rx="5" {...tint} />
      </g>
      <path d="M84 63v14M92 63v14M100 63v14M120 63v14M128 63v14M136 63v14" className="stroke-background" strokeWidth="2" />
    </Emblem>
  );
}

/** Program phases under a rising line. */
function PerformanceEmblem({ className }: ArtProps) {
  return (
    <Emblem role="performance" className={className}>
      <g {...line} strokeWidth="2">
        <rect x="30" y="88" width="34" height="30" rx="5" {...tint} />
        <rect x="76" y="72" width="34" height="46" rx="5" {...tint} />
        <rect x="122" y="54" width="34" height="64" rx="5" {...solid} />
        <rect x="168" y="36" width="28" height="82" rx="5" {...solid} />
      </g>
      <path d="M26 74C60 70 74 52 96 50s34-14 52-24l36-14" {...line} strokeWidth="3.5" />
      <path d="M168 10l18 1-5 17" {...line} strokeWidth="3.5" />
      <circle cx="96" cy="50" r="5" className="fill-card" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="148" cy="26" r="5" className="fill-card" stroke="currentColor" strokeWidth="2.5" />
    </Emblem>
  );
}

const emblems = {
  nutrition: NutritionEmblem,
  training: TrainingEmblem,
  performance: PerformanceEmblem,
} satisfies Record<EmblemKey, (props: ArtProps) => ReactNode>;

export function RoleEmblem({ role, className }: ArtProps & { role: EmblemKey }) {
  const Art = emblems[role];
  return <Art className={className} />;
}

function Scene({ role, className, children }: ArtProps & { role: RoleKey; children: ReactNode }) {
  return (
    <svg viewBox="0 0 480 340" fill="none" aria-hidden className={className} data-role-scene={role}>
      {children}
    </svg>
  );
}

/** A meal on a kitchen scale, its three macro arcs, and the published per-100 g card. */
async function NutritionScene({ className }: ArtProps) {
  const locale = await requestLocale();

  return (
    <Scene role="nutrition" className={className}>
      <ellipse cx="200" cy="316" rx="150" ry="10" className="fill-background" />
      <path d="M96 262h208l22 46a8 8 0 0 1-8 9H82a8 8 0 0 1-8-9Z" className="fill-elevated" {...line} strokeWidth="2.5" />
      <rect x="160" y="276" width="80" height="27" rx="6" className="fill-background" {...line} strokeWidth="2" />
      <text x="200" y="295" textAnchor="middle" fill="currentColor" fontSize="15" fontFamily="var(--font-mono)">{siteSay(locale, '100 g')}</text>
      <path d="M126 250h148" {...line} strokeWidth="6" />
      <circle cx="200" cy="138" r="112" className="fill-card" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" />
      <circle cx="200" cy="138" r="76" className="fill-elevated" />
      <g strokeWidth="14">
        <Drawn d="M200 44a94 94 0 0 1 86 132" width={14} />
        <g opacity=".6"><Drawn d="M275 194a94 94 0 0 1-146 5" width={14} delay={0.3} /></g>
        <g opacity=".32"><Drawn d="M117 182a94 94 0 0 1 69-137" width={14} delay={0.6} /></g>
      </g>
      <g className="catalog-slide" {...line} strokeWidth="2.5">
        <path d="M150 128c-8-22 12-38 28-28 12-14 34-2 28 16 12 14-4 32-20 26-12 10-34 4-36-14Z" className="fill-background" />
        <circle cx="180" cy="122" r="13" {...solid} />
        <path d="M222 178v-24M222 164l-12-10M222 164l12-12" />
        <circle cx="207" cy="148" r="11" {...solid} />
        <circle cx="223" cy="139" r="13" {...solid} />
        <circle cx="239" cy="149" r="11" {...solid} />
        <path d="M146 176c14-16 36-16 48 0-12 14-34 14-48 0Zm48 0 12-9v18Z" {...tint} />
      </g>
      <path d="M44 62v44a14 14 0 0 0 28 0V62M58 62v150" {...line} strokeWidth="4" />
      <g className="catalog-slide" style={{ animationDelay: '0.3s' }}>
        <rect x="338" y="44" width="124" height="176" rx="14" className="fill-card" {...line} strokeWidth="2.5" />
        <text x="354" y="72" className="fill-foreground" fontSize="13" fontWeight="600">{siteSay(locale, 'por 100 g')}</text>
        <path d="M354 84h92" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5" />
        {[siteSay(locale, 'Proteína'), siteSay(locale, 'Carboidrato'), siteSay(locale, 'Gordura')].map((label, index) => (
          <g key={label}>
            <text x="354" y={106 + index * 36} className="fill-muted" fontSize="11">{label}</text>
            <path d={`M354 ${116 + index * 36}h92`} stroke="currentColor" strokeOpacity=".18" strokeWidth="6" strokeLinecap="round" />
            <path d={`M354 ${116 + index * 36}h${[58, 76, 34][index]}`} stroke="currentColor" strokeOpacity={[1, 0.6, 0.4][index]} strokeWidth="6" strokeLinecap="round" className="catalog-grow" style={{ animationDelay: `${0.5 + index * 0.15}s` }} />
          </g>
        ))}
      </g>
    </Scene>
  );
}

/** A loaded rack, the set list being checked, and the rest clock. */
function TrainingScene({ className }: ArtProps) {
  return (
    <Scene role="training" className={className}>
      <ellipse cx="190" cy="312" rx="176" ry="11" className="fill-background" />
      <g {...line} strokeWidth="3">
        <rect x="84" y="54" width="16" height="250" rx="4" className="fill-elevated" />
        <rect x="278" y="54" width="16" height="250" rx="4" className="fill-elevated" />
        <path d="M60 306h66M252 306h66M100 72h178" />
        <path d="M100 142h16v-12M278 142h-16v-12" />
      </g>
      <path d="M92 168v0M92 190v0M92 212v0M92 234v0M92 92v0M92 112v0M286 168v0M286 190v0M286 212v0M286 234v0M286 92v0M286 112v0" {...line} strokeWidth="5" strokeOpacity=".5" />
      <path d="M14 130h350" {...line} strokeWidth="7" />
      <g {...line} strokeWidth="2.5">
        <rect x="46" y="66" width="22" height="128" rx="8" {...solid} />
        <rect x="26" y="86" width="16" height="88" rx="6" {...tint} />
        <rect x="310" y="66" width="22" height="128" rx="8" {...solid} />
        <rect x="336" y="86" width="16" height="88" rx="6" {...tint} />
      </g>
      <path d="M150 126v8M158 126v8M166 126v8M212 126v8M220 126v8M228 126v8" className="stroke-background" strokeWidth="2.5" />
      <g {...line} strokeWidth="3">
        <path d="M128 262h122v14H128zM142 276v28M236 276v28" {...tint} />
      </g>
      <g className="catalog-slide">
        <rect x="336" y="142" width="130" height="152" rx="14" className="fill-card" {...line} strokeWidth="2.5" />
        {[0, 1, 2, 3].map((index) => (
          <g key={index}>
            <rect x="350" y={158 + index * 32} width="20" height="20" rx="6" {...(index < 3 ? solid : { fill: 'none' })} stroke="currentColor" strokeWidth="2" />
            {index < 3 ? <Drawn d={`M355 ${168 + index * 32}l4 4 7-8`} delay={0.5 + index * 0.25} /> : null}
            <path d={`M382 ${168 + index * 32}h${[66, 58, 66, 48][index]}`} stroke="currentColor" strokeOpacity={index < 3 ? 0.55 : 0.25} strokeWidth="6" strokeLinecap="round" />
          </g>
        ))}
      </g>
      <g>
        <circle cx="410" cy="70" r="46" className="fill-card" stroke="currentColor" strokeOpacity=".25" strokeWidth="8" />
        <Drawn d="M410 24a46 46 0 1 1-44 33" width={8} delay={0.3} />
        <path d="M410 48v22l14 10" {...line} strokeWidth="4" />
      </g>
    </Scene>
  );
}

/** A vial, a U-100 syringe, and the week of a protocol being checked. */
async function CompoundsScene({ className }: ArtProps) {
  const locale = await requestLocale();

  return (
    <Scene role="compounds" className={className}>
      <ellipse cx="132" cy="316" rx="112" ry="10" className="fill-background" />
      <g {...line} strokeWidth="3">
        <rect x="84" y="40" width="96" height="30" rx="7" {...solid} />
        <rect x="94" y="70" width="76" height="14" rx="2" className="fill-elevated" />
        <path d="M98 84h68v16l26 28v168a18 18 0 0 1-18 18H90a18 18 0 0 1-18-18V128l26-28Z" className="fill-card" />
      </g>
      <path d="M74 224h116v72a16 16 0 0 1-16 16H90a16 16 0 0 1-16-16Z" {...solid} />
      <rect x="86" y="146" width="92" height="64" rx="8" className="fill-background" {...line} strokeWidth="2" />
      <path d="M104 178l14-9 14 9v16l-14 9-14-9ZM132 178l14-9 14 9v16l-14 9-14-9Z" transform="translate(0 -8)" {...tint} {...line} strokeWidth="2" />
      <g className="catalog-slide">
        <rect x="226" y="34" width="230" height="166" rx="18" className="fill-card" {...line} strokeWidth="2.5" />
        <path d="M226 72h230" {...line} strokeWidth="2" strokeOpacity=".5" />
        <path d="M246 53h64" {...line} strokeWidth="7" strokeOpacity=".7" />
        {[0, 1, 2, 3, 4, 5, 6].map((day) => (
          <g key={day}>
            <rect x={242 + day * 29} y="88" width="22" height="40" rx="7" {...(day < 4 ? solid : tint)} />
            <rect x={242 + day * 29} y="140" width="22" height="40" rx="7" {...(day % 2 === 0 && day < 4 ? solid : tint)} />
            {day < 4 ? <Drawn d={`M${247 + day * 29} 108l4 5 8-10`} delay={0.4 + day * 0.15} /> : null}
          </g>
        ))}
      </g>
      <g className="catalog-slide" style={{ animationDelay: '0.3s' }}>
        <g {...line} strokeWidth="2.5">
          <rect x="250" y="242" width="156" height="36" rx="6" className="fill-card" />
          <rect x="252.5" y="244.5" width="76" height="31" rx="4" {...solid} stroke="none" />
          <path d="M328 242v36M250 260h-26M224 244v32M406 252h14v16h-14M420 260h44" />
        </g>
        <path d={Array.from({ length: 7 }, (_, index) => `M${270 + index * 19} 242v${index % 3 === 2 ? 16 : 9}`).join('')} {...line} strokeWidth="2" />
        <text x="345" y="298" textAnchor="middle" fill="currentColor" fontSize="13" fontFamily="var(--font-mono)">{siteSay(locale, 'U-100')}</text>
      </g>
    </Scene>
  );
}

/** Program phases that step up under a progression line, toward a flag. */
function PerformanceScene({ className }: ArtProps) {
  const phases = [
    { x: 46, height: 64 },
    { x: 138, height: 104 },
    { x: 230, height: 146 },
    { x: 322, height: 190 },
  ];
  return (
    <Scene role="performance" className={className}>
      <path d="M34 72h412M34 128h412M34 184h412M34 240h412" stroke="currentColor" strokeOpacity=".12" strokeWidth="1.5" strokeDasharray="4 8" />
      {phases.map(({ x, height }, index) => (
        <g key={x}>
          <rect x={x} y={300 - height} width="80" height={height} rx="10" fill="currentColor" fillOpacity={0.1 + index * 0.08} stroke="currentColor" strokeWidth="2.5" />
          <path d={`M${x + 16} ${322 - height}h48M${x + 16} ${336 - height}h32`} stroke="currentColor" strokeOpacity=".6" strokeWidth="5" strokeLinecap="round" />
        </g>
      ))}
      <path d="M30 301h420" {...line} strokeWidth="3" />
      <Drawn d="M40 212C92 206 104 172 178 166s72-46 92-48 62-40 92-52" width={5} />
      {[[86, 193], [178, 166], [270, 118], [362, 66]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="8" className="fill-background" stroke="currentColor" strokeWidth="4" />
      ))}
      <g className="catalog-slide">
        <path d="M424 300V30" {...line} strokeWidth="4" />
        <path d="M424 34c-18-10-30 10-50 0v40c20 10 32-10 50 0Z" {...solid} {...line} strokeWidth="2.5" />
      </g>
      <path d="M70 62l7 18 18 7-18 7-7 18-7-18-18-7 18-7Z" {...solid} />
      <path d="M136 44l4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" {...tint} />
    </Scene>
  );
}

const scenes = {
  nutrition: NutritionScene,
  training: TrainingScene,
  compounds: CompoundsScene,
  performance: PerformanceScene,
} satisfies Record<RoleKey, (props: ArtProps) => ReactNode>;

export async function RoleScene({ role, className }: ArtProps & { role: RoleKey }) {
  const Art = scenes[role];
  return <Art className={className} />;
}
