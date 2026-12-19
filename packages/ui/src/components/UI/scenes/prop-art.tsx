import {
  bodyShapes, isBehind, macroColors, muscleShapes, muscles, PLATE_LIMIT, platePlace,
  type BodyShape, type Muscle, type Prop,
} from '../../../scene-layout';
import { cn } from '../../../cn';

const muscleLabel: Record<Muscle, string> = {
  chest: 'Peito',
  back: 'Costas',
  shoulders: 'Ombros',
  arms: 'Braços',
  core: 'Abdômen',
  glutes: 'Glúteos',
  legs: 'Pernas',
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

function Drawer({ color, label }: Extract<Prop, { kind: 'drawer' }>) {
  return (
    <>
      <path d="M10 46h80l6 12H4z" fill={color} fillOpacity="0.45" />
      <Pill x={34} y={52} turn={20} color={color} />
      <Pill x={62} y={52} turn={-25} color={color} />
      <rect x="2" y="57" width="96" height="36" rx="4" fill="#22335a" stroke={color} strokeWidth="1.5" />
      <rect x="10" y="62" width="80" height="14" rx="2" fill="#eef4ff" />
      <text x="50" y="72" textAnchor="middle" fontSize="9" fontWeight="600" fill="#0b1220" textLength={label.length > 15 ? 74 : undefined} lengthAdjust="spacingAndGlyphs">{label}</text>
      <rect x="40" y="82" width="20" height="4" rx="2" fill="#c8d3e6" />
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
  color, protein, carbohydrate, fat,
}: Extract<Prop, { kind: 'plate' }>) {
  const columns = [[protein, macroColors.protein], [carbohydrate, macroColors.carbohydrate], [fat, macroColors.fat]] as const;
  return (
    <>
      <ellipse cx="50" cy="104" rx="46" ry="13" fill="#eef4ff" stroke={color} strokeWidth="2" />
      <ellipse cx="50" cy="104" rx="32" ry="8" fill="#d5e0f2" />
      {columns.map(([share, own], index) => {
        const tall = Math.min(share, 1) * 84;
        return tall > 0.3 ? (
          <g key={own} transform={`translate(${26 + index * 24} 104)`}>
            <path d={`M-8 0v${-tall}h16v${tall}a8 3 0 0 1-16 0z`} fill={own} />
            <ellipse cy={-tall} rx="8" ry="3" fill="#fff" fillOpacity="0.35" />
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

function Body({
  color, lit, also = [], side, onPickMuscle,
}: Extract<Prop, { kind: 'body' }> & {
  side?: 'front' | 'back';
  onPickMuscle?: (muscle: Muscle) => void;
}) {
  const behind = side === undefined ? lit !== null && isBehind(lit) : side === 'back';
  const round = ({ at: [x, y], size: [wide, tall], lean }: BodyShape, fill: string, key: string) => (
    <ellipse key={key} rx={wide * 37} ry={tall * 37} fill={fill} transform={`translate(${50 + x * 37} ${61 - y * 37}) rotate(${(-lean * 180) / Math.PI})`} />
  );
  const shown = muscles.filter((muscle) => (
    (muscle === 'back' || muscle === 'glutes') === behind
    || ['shoulders', 'arms', 'legs'].includes(muscle)
  ));
  return (
    <>
      {bodyShapes.map((own, index) => round(own, '#33466f', `b${index}`))}
      {shown.map((muscle) => {
        const fill = muscle === lit
          ? color
          : also.includes(muscle) ? `color-mix(in srgb, ${color} 45%, #47608f)` : '#47608f';
        const shapes = muscleShapes[muscle].map((own, index) => round(own, fill, `${muscle}${index}`));
        if (!onPickMuscle) return shapes;
        const pick = () => onPickMuscle(muscle);
        const first = muscleShapes[muscle][0]!;
        const hit = round({
          ...first,
          size: [first.size[0] * 1.6, first.size[1] * 1.6, first.size[2]],
        }, 'transparent', `${muscle}-hit`);
        return (
          <g
            key={muscle}
            role="button"
            tabIndex={0}
            aria-label={muscleLabel[muscle]}
            data-testid={`body-muscle-${muscle}`}
            className="cursor-pointer"
            onClick={pick}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              pick();
            }}
          >
            {hit}
            {shapes}
          </g>
        );
      })}
    </>
  );
}

const draw = (
  prop: Prop,
  body?: { side?: 'front' | 'back'; onPickMuscle?: (muscle: Muscle) => void },
) => {
  if (prop.kind === 'tower') return <Tower {...prop} />;
  if (prop.kind === 'plate') return <Plate {...prop} />;
  if (prop.kind === 'bar') return <Bar {...prop} />;
  if (prop.kind === 'body') return <Body {...prop} {...body} />;
  if (prop.kind === 'ampoule') return <Ampoule {...prop} />;
  if (prop.kind === 'dial') return <Dial {...prop} />;
  return prop.kind === 'jar' ? <Jar {...prop} /> : <Drawer {...prop} />;
};

/** The flat drawing of one object, for the cards and for a visitor without 3D (decision 0026). */
export function PropArt({
  prop, className, side, onPickMuscle,
}: {
  prop: Prop;
  className?: string;
  /** Front or back of a body, when the drawing must show that side before a muscle is chosen. */
  side?: 'front' | 'back';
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
      {draw(prop, { side, onPickMuscle })}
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
