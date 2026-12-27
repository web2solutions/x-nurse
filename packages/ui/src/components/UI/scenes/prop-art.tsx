'use client';

import { useUiSay } from '../../../ui-locale';

import { atlasFile } from '../../../atlas-files';
import { atlasOutline } from '../../../atlas-men';
import {
  isBehind, macroColors, muscles, PLATE_LIMIT, platePlace, type BodySystem, type Look, type Muscle, type PackForm, type Prop,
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

/** The outline of each form, its label, and the piece in the color of the purpose. */
const packs: Record<PackForm, { body: string; lid: string; seal?: string; label: [y: number, height: number] }> = {
  vial: { body: 'M38 40h24v3q9 2 9 11v52a5 5 0 0 1-5 5H34a5 5 0 0 1-5-5V54q0-9 9-11z', lid: 'M36 14h28v11H36z', seal: 'M38 25h24v13H38z', label: [58, 42] },
  liquid: { body: 'M38 40h24v3q9 2 9 11v52a5 5 0 0 1-5 5H34a5 5 0 0 1-5-5V54q0-9 9-11z', lid: 'M36 14h28v11H36z', seal: 'M38 25h24v13H38z', label: [58, 42] },
  pen: { body: 'M36 26h28v66l-5 24H41l-5-24z', lid: 'M36 12h28v14H36z', label: [40, 40] },
  capsules: { body: 'M24 38h52a4 4 0 0 1 4 4v68a6 6 0 0 1-6 6H26a6 6 0 0 1-6-6V42a4 4 0 0 1 4-4z', lid: 'M24 20h52v16H24z', label: [58, 36] },
  cream: { body: 'M14 72h72v38a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z', lid: 'M12 50h76v20H12z', label: [80, 28] },
  spray: { body: 'M40 50h20q12 4 12 14v46a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6V64q0-10 12-14z', lid: 'M46 14h8l4 24h10v6H32v-6h10z', label: [70, 34] },
};

function Pack({ form, color, label: [name, amount, note] }: Extract<Prop, { kind: 'pack' }>) {
  const { body, lid, seal, label: [top, height] } = packs[form];
  return (
    <>
      <path d={body} {...glass} />
      <path d={lid} fill={color} />
      {seal ? <path d={seal} fill="#c8d3e6" /> : null}
      <rect x="22" y={top} width="56" height={height} rx="2" fill="#fff" stroke="#c8d3e6" strokeWidth="0.6" />
      <rect x="22" y={top} width="56" height={height * 0.22} fill={color} />
      <text x="50" y={top + height * 0.16} textAnchor="middle" fontSize={Math.min(5, 84 / Math.max(note.length, 1))} fontWeight="700" fill="#0b1220">{note}</text>
      <text x="50" y={top + height * 0.56} textAnchor="middle" fontSize={Math.min(9, 78 / name.length)} fontWeight="800" fill="#0b1220">{name}</text>
      <text x="50" y={top + height * 0.86} textAnchor="middle" fontSize={Math.min(7.5, 78 / Math.max(amount.length, 1))} fontWeight="700" fill="#b91c1c">{amount}</text>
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
  color, places, lit, shown = null, sex, wide, system, looks = [],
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
            <circle r={chosen ? 3.6 : wide ? 3.2 : 2} fill={color} fillOpacity={chosen || lit === null ? 1 : 0.45} />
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
  if (prop.kind === 'pack') return <Pack {...prop} />;
  if (prop.kind === 'piece' || prop.kind === 'molecule') {
    return <Plaque title={prop.name} lines={prop.note ? [prop.note] : []} color={prop.color} />;
  }
  if (prop.kind === 'seal') return <Plaque title={prop.grade} lines={[]} color={prop.color} />;
  if (prop.kind === 'bar') return <Bar {...prop} />;
  if (prop.kind === 'body') return <Body {...prop} {...body} />;
  if (prop.kind === 'ampoule') return <Ampoule {...prop} />;
  if (prop.kind === 'dial') return <Dial {...prop} />;
  return prop.kind === 'jar' ? <Jar {...prop} /> : <Signals {...prop} {...body} />;
};

/** The poster of a plate: the published words, large enough to read, on a dark field. */
function Plaque({
  title, lines, color,
}: { title: string; lines: readonly string[]; color: string }) {
  return (
    <>
      <rect x="4" y="18" width="92" height="88" rx="4" fill="#10192c" />
      <rect x="4" y="18" width="92" height="6" fill={color} />
      <text
        x="50"
        y={lines.length ? 42 : 68}
        textAnchor="middle"
        fontSize={lines.length ? 8 : 11}
        fontWeight="700"
        fill="#f4f7ff"
      >
        {title}
      </text>
      {lines.map((line, index) => (
        <text
          key={line}
          x="50"
          y={58 + index * 12}
          textAnchor="middle"
          fontSize="7"
          fontWeight="600"
          fill="#f4f7ff"
        >
          {line}
        </text>
      ))}
    </>
  );
}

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
