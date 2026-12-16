import type { ReactNode } from 'react';

/**
 * Illustrations of the home page (005/FR-027): one emblem and one scene per role, and the arc
 * of a day. Inline SVG on the theme tokens, in the line style of `illustrations.tsx`. The color
 * of a role comes from `currentColor`. Every drawing is decorative and conceptual: it shows no
 * person, no dose, and no figure that could be read as someone's record. The `catalog-*`
 * classes draw once and show the finished figure under reduced motion (AC-027.4).
 */

export type RoleKey = 'nutrition' | 'training' | 'containment' | 'performance';

type ArtProps = { className?: string };

const line = { stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const tint = { fill: 'currentColor', fillOpacity: 0.14 } as const;
const solid = { fill: 'currentColor', fillOpacity: 0.32 } as const;

function Drawn({ d, delay = 0, width = 2.5 }: { d: string; delay?: number; width?: number }) {
  return (
    <path d={d} pathLength={1} className="catalog-draw" strokeWidth={width} style={{ animationDelay: `${delay}s` }} {...line} strokeLinecap="butt" />
  );
}

function Emblem({ role, className, children }: ArtProps & { role: RoleKey; children: ReactNode }) {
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

/** A vial held by a shield. */
function ContainmentEmblem({ className }: ArtProps) {
  return (
    <Emblem role="containment" className={className}>
      <path d="M110 12l46 16v38c0 32-20 52-46 63-26-11-46-31-46-63V28Z" {...tint} {...line} strokeWidth="2.5" />
      <g {...line} strokeWidth="2.5">
        <rect x="97" y="36" width="26" height="10" rx="2.5" className="fill-elevated" />
        <path d="M100 46h20v8l7 8v34a7 7 0 0 1-7 7h-20a7 7 0 0 1-7-7V62l7-8Z" className="fill-card" />
      </g>
      <path d="M94.5 78h31v18a5.5 5.5 0 0 1-5.5 5.5h-20a5.5 5.5 0 0 1-5.5-5.5Z" {...solid} />
      <path d="M32 46v48M26 46h12M26 58h8M26 70h12M26 82h8M26 94h12M188 46v48M182 46h12M186 58h8M182 70h12M186 82h8M182 94h12" {...line} strokeWidth="2" strokeOpacity=".45" />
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
  containment: ContainmentEmblem,
  performance: PerformanceEmblem,
} satisfies Record<RoleKey, (props: ArtProps) => ReactNode>;

export function RoleEmblem({ role, className }: ArtProps & { role: RoleKey }) {
  const Art = emblems[role];
  return <Art className={className} />;
}

/** The brand mark that joins the four roles in the hero. */
export function CoachMark({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 96 96" fill="none" aria-hidden className={className}>
      <rect x="5" y="5" width="86" height="86" rx="26" className="fill-background stroke-primary" strokeWidth="2.5" />
      <rect x="13" y="13" width="70" height="70" rx="19" className="fill-primary/20" />
      <Drawn d="M30 30l36 36" width={8} />
      <Drawn d="M66 30L30 66" width={8} delay={0.35} />
      <circle cx="48" cy="48" r="7" className="fill-accent" />
    </svg>
  );
}

function Scene({ role, className, children }: ArtProps & { role: RoleKey; children: ReactNode }) {
  return (
    <svg viewBox="0 0 480 340" fill="none" aria-hidden className={className} data-role-scene={role}>
      {children}
    </svg>
  );
}

/** A meal on a kitchen scale, its three macro arcs, and the published per-100 g card. */
function NutritionScene({ className }: ArtProps) {
  return (
    <Scene role="nutrition" className={className}>
      <ellipse cx="200" cy="316" rx="150" ry="10" className="fill-background" />
      <path d="M96 262h208l22 46a8 8 0 0 1-8 9H82a8 8 0 0 1-8-9Z" className="fill-elevated" {...line} strokeWidth="2.5" />
      <rect x="160" y="276" width="80" height="27" rx="6" className="fill-background" {...line} strokeWidth="2" />
      <text x="200" y="295" textAnchor="middle" fill="currentColor" fontSize="15" fontFamily="var(--font-mono)">100 g</text>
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
        <text x="354" y="72" className="fill-foreground" fontSize="13" fontWeight="600">por 100 g</text>
        <path d="M354 84h92" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5" />
        {['Proteína', 'Carboidrato', 'Gordura'].map((label, index) => (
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

/** A labeled vial, a U-100 syringe, cold storage, and the evidence scale. */
function ContainmentScene({ className }: ArtProps) {
  return (
    <Scene role="containment" className={className}>
      <path d="M240 14l150 46v102c0 84-62 138-150 170C152 300 90 246 90 162V60Z" {...tint} />
      <Drawn d="M240 14l150 46v102c0 84-62 138-150 170C152 300 90 246 90 162V60Z" />
      <g {...line} strokeWidth="3">
        <rect x="200" y="58" width="80" height="26" rx="6" {...solid} />
        <rect x="208" y="84" width="64" height="12" rx="2" className="fill-elevated" />
        <path d="M212 96h56v12l20 22v112a14 14 0 0 1-14 14h-68a14 14 0 0 1-14-14V130l20-22Z" className="fill-card" />
      </g>
      <path d="M194 206h92v36a12 12 0 0 1-12 12h-68a12 12 0 0 1-12-12Z" {...solid} />
      <rect x="202" y="142" width="76" height="52" rx="6" className="fill-background" {...line} strokeWidth="1.5" />
      <path d="M212 156h44M212 168h56M212 180h30" stroke="currentColor" strokeOpacity=".6" strokeWidth="4" strokeLinecap="round" />
      <g className="catalog-slide">
        <g {...line} strokeWidth="2.5">
          <rect x="76" y="268" width="216" height="34" rx="6" className="fill-card" />
          <rect x="78.5" y="270.5" width="104" height="29" rx="4" {...solid} stroke="none" />
          <path d="M182 268v34M76 285H46M46 270v30M292 278h14v14h-14M306 285h62" />
        </g>
        <path d={Array.from({ length: 10 }, (_, index) => `M${98 + index * 19} 268v${index % 5 === 4 ? 16 : 9}`).join('')} {...line} strokeWidth="2" />
        <text x="236" y="297" fill="currentColor" fontSize="11" fontFamily="var(--font-mono)">U-100</text>
      </g>
      <g {...line} strokeWidth="2.5">
        <path d="M40 62a13 13 0 0 1 26 0v88a24 24 0 1 1-26 0Z" className="fill-card" />
        <circle cx="53" cy="170" r="13" {...solid} stroke="none" />
        <path d="M53 162v-36" strokeWidth="7" />
        <path d="M78 74h12M78 92h8M78 110h12M78 128h8" strokeOpacity=".5" />
      </g>
      <g className="catalog-slide" style={{ animationDelay: '0.3s' }}>
        <rect x="372" y="178" width="96" height="112" rx="14" className="fill-card" {...line} strokeWidth="2.5" />
        {['A', 'B', 'C'].map((grade, index) => (
          <g key={grade}>
            <text x="386" y={206 + index * 30} fill="currentColor" fontSize="15" fontWeight="700" fontFamily="var(--font-mono)">{grade}</text>
            <path d={`M406 ${201 + index * 30}h${48 - index * 14}`} stroke="currentColor" strokeOpacity={0.9 - index * 0.28} strokeWidth="7" strokeLinecap="round" />
          </g>
        ))}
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
  containment: ContainmentScene,
  performance: PerformanceScene,
} satisfies Record<RoleKey, (props: ArtProps) => ReactNode>;

export function RoleScene({ role, className }: ArtProps & { role: RoleKey }) {
  const Art = scenes[role];
  return <Art className={className} />;
}

/** The arc of a day, from sunrise to night, over the four columns of the day section. */
export function DayArc({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 1200 130" fill="none" aria-hidden className={className}>
      <path d="M40 124C260 20 420 14 600 14s340 6 560 110" className="stroke-border" strokeWidth="2" strokeDasharray="3 9" strokeLinecap="round" />
      <g className="text-accent">
        <circle cx="150" cy="78" r="17" className="fill-background" stroke="currentColor" strokeWidth="3" />
        <path d="M150 48v-9M150 117v-9M120 78h-9M189 78h-9M129 57l-6-6M177 105l-6-6M171 57l6-6M123 105l6-6" {...line} strokeWidth="3" />
      </g>
      <circle cx="450" cy="22" r="7" className="fill-background stroke-primary" strokeWidth="3" />
      <circle cx="750" cy="22" r="7" className="fill-background stroke-primary" strokeWidth="3" />
      <g className="text-primary">
        <path d="M1064 60a22 22 0 1 0 14 38 26 26 0 0 1-14-38Z" className="fill-background" {...line} strokeWidth="3" />
        <path d="M1100 48l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="currentColor" />
      </g>
    </svg>
  );
}
