'use client';

import { useUiSay } from '../../../ui-locale';

import { atlasFile } from '../../../atlas-files';
import { atlasOutline } from '../../../atlas-men';
import {
  isBehind, macroColors, muscles, PLATE_LIMIT, platePlace, type BodySystem, type Look, type Muscle, type Prop,
} from '../../../scene-layout';
import { isDrink } from '../../../plate-layout';
import { cn } from '../../../cn';

const muscleLabel: Record<Muscle, string> = {
  chest: "Peito",
  back: "Costas",
  shoulders: "Ombros",
  arms: "Braços",
  core: "Abdômen",
  glutes: "Glúteos",
  legs: "Pernas",
};

const glass = { fill: '#dbeafe', fillOpacity: 0.08, stroke: '#9fb4d8', strokeOpacity: 0.7, strokeWidth: 1.6 };

/** A two-tone capsule around its own center. */
function Pill({ x, y, turn, color }: { x: number; y: number; turn: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <rect x="-9" y="-4.5" width="18" height="9" rx="4.5" fill="#f8fafc" />
      <path d="M0-4.5h4.5a4.5 4.5 0 0 1 0 9H0z" fill={color} />
    </g>
  );
}

function Ampoule({ color, low, high }: Extract<Prop, { kind: 'ampoule' }>) {
  const fluid = (share: number) => ({ y: 114 - share * 60, height: share * 60 });
  return (
    <>
      <rect x="27" width="46" {...fluid(high)} fill={color} fillOpacity="0.34" />
      <rect x="27" width="46" {...fluid(low)} fill={color} />
      <path d="M41 34h18v5q15 4 15 14v57a6 6 0 0 1-6 6H32a6 6 0 0 1-6-6V53q0-10 15-14z" {...glass} />
      <rect x="37" y="20" width="26" height="14" rx="2" fill="#c8d3e6" />
      <rect x="39" y="13" width="22" height="8" rx="2" fill={color} />
    </>
  );
}

function Dial({
  color, low, high, hour,
}: Extract<Prop, { kind: 'dial' }>) {
  const bars = (values: number[], opacity: number) => values.map((value, index) => (
    <rect
      key={index}
      x="-2.1"
      y={-(22 + value * 30)}
      width="4.2"
      height={Math.max(value * 30, 1)}
      rx="1"
      transform={`rotate(${(index / values.length) * 360})`}
      fill={color}
      fillOpacity={(hour === null || index <= hour ? 1 : 0.3) * opacity}
    />
  ));
  return (
    <g transform="translate(50 62)">
      {bars(high, 0.34)}
      {bars(low, 1)}
      <circle r="19" fill="#22335a" stroke="#c8d3e6" strokeWidth="2" />
      <Pill x={0} y={0} turn={-45} color={color} />
    </g>
  );
}

function Jar({ color, pills }: Extract<Prop, { kind: 'jar' }>) {
  return (
    <>
      {Array.from({ length: Math.min(pills, 24) }, (_, index) => (
        <Pill key={index} x={32 + (index % 4) * 12} y={104 - Math.floor(index / 4) * 11} turn={index * 67} color={color} />
      ))}
      <path d="M28 24h44v6q10 4 10 16v60a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8V46q0-12 10-16z" {...glass} />
      <rect x="25" y="10" width="50" height="15" rx="4" fill={color} />
    </>
  );
}

function Tower({ floors, height }: Extract<Prop, { kind: 'tower' }>) {
  const standing = floors.filter(({ on }) => on);
  const each = (Math.max(height, 0.08) * 100) / Math.max(floors.length, 1);
  return (
    <>
      <rect x="14" y="115" width="72" height="4" rx="2" fill="#c8d3e6" fillOpacity="0.4" />
      {standing.map(({ color }, index) => (
        <g key={index} transform={`translate(0 ${114 - (index + 1) * each})`}>
          <rect x="26" width="48" height={Math.max(each * 0.88, 1)} rx={Math.min(3, each / 3)} fill={color} />
          <rect x="62" width="12" height={Math.max(each * 0.88, 1)} rx={Math.min(3, each / 3)} fill="#0b1220" fillOpacity="0.22" />
        </g>
      ))}
    </>
  );
}

function Plate({
  color, protein, carbohydrate, fat, food, labels,
}: Extract<Prop, { kind: 'plate' }>) {
  const drink = isDrink(food);
  const columns = [
    [protein, macroColors.protein, labels?.protein],
    [carbohydrate, macroColors.carbohydrate, labels?.carbohydrate],
    [fat, macroColors.fat, labels?.fat],
  ] as const;
  return (
    <>
      {drink ? (
        <>
          <path d="M5 66h26l-3 40H8z" fill={food.tone} />
          <path d="M3 52h30l-4 56H7z" {...glass} />
          {food.kind === 'shaker' ? <path d="M2 43h32v10H2z" fill="#2f6fed" /> : null}
        </>
      ) : (
        <>
          <ellipse cx="50" cy="104" rx="46" ry="13" fill="#eef4ff" stroke={color} strokeWidth="2" />
          <ellipse cx="50" cy="104" rx="32" ry="8" fill="#d5e0f2" />
        </>
      )}
      {columns.map(([share, own, label], index) => {
        const tall = Math.min(share, 1) * (labels ? 70 : 84);
        return tall > 0.3 ? (
          <g key={own} transform={`translate(${drink ? 48 + index * 20 : 26 + index * 24} 104)`}>
            <path d={`M-8 0v${-tall}h16v${tall}a8 3 0 0 1-16 0z`} fill={own} />
            <ellipse cy={-tall} rx="8" ry="3" fill="#fff" fillOpacity="0.35" />
            {label ? <text y={-tall - 5} textAnchor="middle" fontSize="6" fontWeight="600" fill="currentColor">{label[1]}</text> : null}
          </g>
        ) : null;
      })}
    </>
  );
}

function Bar({ plates }: Extract<Prop, { kind: 'bar' }>) {
  return (
    <g transform="translate(50 64)">
      <rect x="-49" y="-1.6" width="98" height="3.2" rx="1.6" fill="#c8d3e6" />
      {plates.slice(0, PLATE_LIMIT).map((color, index) => (
        <rect key={index} x={platePlace(index, plates.length) * 29 - 1.2} y="-27" width="2.4" height="54" rx="1" fill={color} />
      ))}
    </g>
  );
}

/** One picture of the atlas, at the scale of the outlines and of the signals. */
function Picture({ name }: { name: string }) {
  return <image href={atlasFile(`${name}.webp`)} x="0" y="0" width="100" height="122" />;
}

function Body({
  color, lit, also = [], side, onPickMuscle,
}: Extract<Prop, { kind: 'body' }> & {
  side?: 'front' | 'back';
  onPickMuscle?: (muscle: Muscle) => void;
}) {
  const say = useUiSay();
  const behind = side === undefined ? lit !== null && isBehind(lit) : side === 'back';
  const paths = atlasOutline[behind ? 'back' : 'front'];
  return (
    <>
      <Picture name={behind ? 'costas' : 'frente'} />
      {muscles.map((muscle) => {
        const path = paths[muscle];
        if (!path) return null;
        const strength = muscle === lit ? 0.72 : also.includes(muscle) ? 0.36 : 0;
        const shape = strength > 0
          ? <path key={muscle} d={path} fill={color} fillOpacity={strength} fillRule="evenodd" /> : null;
        // The trapezius shows from the front too, but the back is chosen on its own side only.
        const own = isBehind(muscle) === behind || ['shoulders', 'arms', 'legs'].includes(muscle);
        if (!onPickMuscle || !own) return shape;
        const pick = () => onPickMuscle(muscle);
        return (
          <g
            key={muscle}
            role="button"
            tabIndex={0}
            aria-label={say(muscleLabel[muscle])}
            data-testid={`body-muscle-${muscle}`}
            className="cursor-pointer"
            onClick={pick}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== ' ') return;
              event.preventDefault();
              pick();
            }}
          >
            <path d={path} fill="transparent" stroke="transparent" strokeWidth="3" />
            {shape}
          </g>
        );
      })}
    </>
  );
}

/** How much closer the drawing of the skin is. */
const NEAR = 2.4;

/**
 * The body with its signals: the chosen one large, with a ring; the others small. Looks draw the
 * body with its skin, from closer (023/FR-023).
 */
function Signals({
  color, places, lit, shown = null, sex, system, looks = [],
}: Extract<Prop, { kind: 'signals' }> & {
  system?: BodySystem | null; looks?: readonly Look[];
}) {
  const place = lit === null ? null : places[lit];
  const own = system === undefined ? place?.system : system;
  const whose = sex ?? (place && !place.men ? 'women' : 'men');
  const start = whose === 'women' ? 'women-' : '';
  const spots = places.flatMap((one, index) => {
    const spot = one?.[whose];
    return one && spot && (!shown || shown.includes(index)) ? [{ ...spot, slug: one.slug, index }] : [];
  });
  const [look] = looks;
  const seen = lit === null ? spots : spots.filter(({ index }) => index === lit);
  const middle = seen.reduce((sum, { y }) => sum + y, 0) / Math.max(seen.length, 1);
  const behind = look !== undefined && seen.some(({ z }) => z < 0) && seen.length === 1;
  const close = look ? NEAR : 1;
  return (
    <g transform={look ? `translate(50 61) scale(${NEAR}) translate(-50 ${middle * 37 - 61})` : undefined}>
      <Picture name={`${start}${look ? `pele-${look}${behind ? '-costas' : ''}` : own ?? 'frente'}`} />
      {spots.map(({
        slug, x, y, index,
      }) => {
        const chosen = index === lit;
        return (
          <g key={slug} transform={`translate(${50 + x * 37} ${61 - y * 37}) scale(${1 / close})`} data-signal={slug} data-index={index} data-lit={chosen}>
            {chosen ? <circle r="8" fill={color} fillOpacity="0.25" stroke={color} strokeWidth="1.2" /> : null}
            <circle r={chosen ? 3.6 : 2} fill={color} fillOpacity={chosen || lit === null ? 1 : 0.45} />
          </g>
        );
      })}
    </g>
  );
}

const draw = (
  prop: Prop,
  body?: {
    side?: 'front' | 'back'; onPickMuscle?: (muscle: Muscle) => void; system?: BodySystem | null;
    looks?: readonly Look[];
  },
) => {
  if (prop.kind === 'tower') return <Tower {...prop} />;
  if (prop.kind === 'plate') return <Plate {...prop} />;
  if (prop.kind === 'bar') return <Bar {...prop} />;
  if (prop.kind === 'body') return <Body {...prop} {...body} />;
  if (prop.kind === 'ampoule') return <Ampoule {...prop} />;
  if (prop.kind === 'dial') return <Dial {...prop} />;
  return prop.kind === 'jar' ? <Jar {...prop} /> : <Signals {...prop} {...body} />;
};

/** The flat drawing of one object, for the cards and for a visitor without 3D (decision 0026). */
export function PropArt({
  prop, className, side, system, looks, onPickMuscle,
}: {
  prop: Prop;
  className?: string;
  /** Front or back of a body, when the drawing must show that side before a muscle is chosen. */
  side?: 'front' | 'back';
  /** The system a body with signals shows; without it, the one of the chosen signal. */
  system?: BodySystem | null;
  /** What the skin of that body shows. */
  looks?: readonly Look[];
  /** When set, each visible muscle is a tap target (016/FR-004, AC-004.1). */
  onPickMuscle?: (muscle: Muscle) => void;
}) {
  return (
    <svg
      viewBox="0 0 100 124"
      aria-hidden={onPickMuscle ? undefined : true}
      className={className}
      data-prop={prop.kind}
    >
      {draw(prop, {
        side, system, looks, onPickMuscle,
      })}
    </svg>
  );
}

/** The poster of a scene of objects: the chosen one large, the others beside it. */
export function PropRow({ props, selected }: { props: Prop[]; selected: number | null }) {
  return (
    <div className="flex max-h-full flex-wrap items-center justify-center gap-3 overflow-hidden p-4">
      {props.map((prop, index) => (
        <PropArt key={index} prop={prop} className={cn('w-20 transition-transform motion-reduce:transition-none', index === selected && 'scale-125')} />
      ))}
    </div>
  );
}
