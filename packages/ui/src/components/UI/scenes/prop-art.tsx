import type { Prop } from '../../../scene-layout';
import { cn } from '../../../cn';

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
      // eslint-disable-next-line react/no-array-index-key -- a bar is its hour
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
        // eslint-disable-next-line react/no-array-index-key -- the capsules are all alike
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

const draw = (prop: Prop) => {
  if (prop.kind === 'ampoule') return <Ampoule {...prop} />;
  if (prop.kind === 'dial') return <Dial {...prop} />;
  return prop.kind === 'jar' ? <Jar {...prop} /> : <Drawer {...prop} />;
};

/** The flat drawing of one object, for the cards and for a visitor without 3D (decision 0026). */
export function PropArt({ prop, className }: { prop: Prop; className?: string }) {
  return (
    <svg viewBox="0 0 100 124" aria-hidden className={className} data-prop={prop.kind}>{draw(prop)}</svg>
  );
}

/** The poster of a scene of objects: the chosen one large, the others beside it. */
export function PropRow({ props, selected }: { props: Prop[]; selected: number | null }) {
  return (
    <div className="flex max-h-full flex-wrap items-center justify-center gap-3 overflow-hidden p-4">
      {props.map((prop, index) => (
        // eslint-disable-next-line react/no-array-index-key -- the places never move
        <PropArt key={index} prop={prop} className={cn('w-20 transition-transform motion-reduce:transition-none', index === selected && 'scale-125')} />
      ))}
    </div>
  );
}
