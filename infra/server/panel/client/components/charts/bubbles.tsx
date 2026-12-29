import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import {
  forceCollide, forceSimulation, forceX, forceY, type Simulation, type SimulationNodeDatum,
} from 'd3-force';
import { scaleSqrt } from 'd3-scale';
import Stage, { still, type Tip } from './stage.tsx';

export type Bubble = {
  key: string;
  name: string;
  group: string;
  value: number;
  color: string;
  note: string;
  onOpen: () => void
};
type Ball = SimulationNodeDatum & { key: string; r: number };
type Running = { own: Simulation<Ball & { group: string }, undefined>; show: () => void };

function Drawing({
  bubbles, groups, format, width, height, tip,
}: {
  bubbles: readonly Bubble[];
  groups: readonly { key: string; name: string }[];
  format: (value: number) => string;
  width: number;
  height: number;
  tip: Tip
}) {
  const most = Math.max(1, ...bubbles.map(({ value }) => value));
  const radius = scaleSqrt([0, most], [3, Math.min(width, height) / Math.max(5, Math.sqrt(groups.length) * 3)]);
  const across = Math.max(1, Math.round(Math.sqrt(groups.length * (width / height))));
  const rows = Math.ceil(groups.length / across);
  const middle = (group: string): [number, number] => {
    const index = groups.findIndex(({ key }) => key === group);
    return [((index % across) + 0.5) * (width / across), (Math.floor(index / across) + 0.55) * (height / rows)];
  };
  const [places, setPlaces] = useState<ReadonlyMap<string, readonly [number, number]>>(new Map());
  const shape = bubbles.map(({ key }) => key).join();
  // The balls keep their place while only their size changes a little.
  const balls = useMemo(() => bubbles.map(({ key, group, value }): Ball & { group: string } => {
    const [x, y] = places.get(key) ?? middle(group);
    return {
      key, group, r: radius(value), x: x + Math.random(), y: y + Math.random(),
    };
  }), [shape, width, height]);
  const running = useRef<Running>(null);
  useEffect(() => {
    const own = forceSimulation(balls)
      .force('x', forceX<Ball & { group: string }>(({ group }) => middle(group)[0]).strength(0.12))
      .force('y', forceY<Ball & { group: string }>(({ group }) => middle(group)[1]).strength(0.12))
      .force('apart', forceCollide<Ball>(({ r }) => r + 1.5));
    const show = () => setPlaces(new Map(balls.map(({
      key, x = 0, y = 0, r,
    }) => [key, [Math.max(r, Math.min(width - r, x)), Math.max(r, Math.min(height - r, y))]])));
    running.current = { own, show };
    if (still()) {
      own.stop().tick(160);
      show();
    } else own.on('tick', show);
    return () => { own.stop(); };
  }, [balls]);
  // A program that grows pushes its neighbors. A change below one pixel moves nothing.
  const sizes = bubbles.map(({ value }) => Math.round(radius(value))).join();
  useEffect(() => {
    if (!running.current) return;
    const { own, show } = running.current;
    const now = new Map(bubbles.map(({ key, value }) => [key, radius(value)]));
    balls.forEach((ball) => { Object.assign(ball, { r: now.get(ball.key) ?? ball.r }); });
    own.force('apart', forceCollide<Ball>(({ r }) => r + 1.5));
    if (still()) {
      own.tick(60);
      show();
    } else own.alpha(Math.max(own.alpha(), 0.2)).restart();
  }, [balls, sizes]);
  return (
    <svg width={width} height={height}>
      {groups.map(({ key, name }) => {
        const [x, y] = middle(key);
        return <text key={key} x={x} y={y - height / rows / 2 + 14} textAnchor="middle" className="fill-muted-foreground text-xs">{name}</text>;
      })}
      {bubbles.map((bubble) => {
        const [x, y] = places.get(bubble.key) ?? middle(bubble.group);
        const r = radius(bubble.value);
        return (
          <g key={bubble.key} transform={`translate(${x} ${y})`} role="button" tabIndex={0} aria-label={r > 20 ? undefined : bubble.name} aria-description={`${bubble.name}: ${format(bubble.value)}`} className="cursor-pointer" onClick={bubble.onOpen} onKeyDown={({ key }) => { if (key === 'Enter') bubble.onOpen(); }} onPointerMove={(event) => tip.show(event, <><strong>{bubble.name}</strong><br />{format(bubble.value)}<br />{bubble.note}</>)} onPointerLeave={tip.hide}>
            <circle r={r} fill={bubble.color} fillOpacity={0.35} stroke={bubble.color} strokeWidth={1.4} className="transition-[r] duration-500 hover:[fill-opacity:0.6]" />
            {r > 20 ? <text textAnchor="middle" dy="0.32em" className="pointer-events-none fill-foreground text-[11px]">{bubble.name.slice(0, Math.floor(r / 3.4))}</text> : null}
          </g>
        );
      })}
    </svg>
  );
}
/** Many programs at once: the size is what each uses, and each stays beside its own service. */
export default function Bubbles({ label, ...asked }: Omit<Parameters<typeof Drawing>[0], 'width' | 'height' | 'tip'> & { label: string }) {
  return <Stage label={label} least={360}>{(size) => <Drawing {...asked} {...size} />}</Stage>;
}
