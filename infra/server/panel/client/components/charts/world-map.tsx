import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { drag } from 'd3-drag';
import {
  geoArea, geoCentroid, geoDistance, geoGraticule10, geoNaturalEarth1, geoOrthographic, geoPath,
} from 'd3-geo';
import { scaleSqrt } from 'd3-scale';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import {
  Globe, Map as Flat, Minus, Plus,
} from 'lucide-react';
import { Button } from '../../kit.ts';
import { countryOf, many } from '../../words.ts';
import { world } from '../drawings/world.ts';
import Stage, { type Tip } from './stage.tsx';

type Shape = { type: 'MultiPolygon'; coordinates: [number, number][][][] };
type Land = { code: string; shape: Shape; middle: [number, number]; area: number };

/** The outlines are kept as small steps over a flat map of 1000 by 500, so they go back to degrees here. */
const lands: readonly Land[] = world.flatMap(([code, outline]) => {
  const rings = outline.split('M').slice(1).map((text) => {
    const [start = '', steps = ''] = text.replace('z', '').split('l');
    const numbers = (part: string) => (part.match(/-?\d+/gu) ?? []).map(Number);
    let [x = 0, y = 0] = numbers(start);
    const places: [number, number][] = [[x, y]];
    const moves = numbers(steps);
    for (let index = 0; index + 1 < moves.length; index += 2) {
      x += moves[index]!;
      y += moves[index + 1]!;
      places.push([x, y]);
    }
    places.push(places[0]!);
    return places.map(([left, top]): [number, number] => [(left / 1000) * 360 - 180, 84 - (top / 500) * 180]);
  // The hole of a country inside another one goes the other way around. The inner country is drawn over it.
  }).filter((ring) => ring.length > 3 && geoArea({ type: 'Polygon', coordinates: [ring] }) < 2 * Math.PI);
  if (rings.length === 0) return [];
  const largest = rings.map((ring) => ({ ring, area: geoArea({ type: 'Polygon', coordinates: [ring] }) })).sort((one, other) => other.area - one.area)[0]!;
  return [{
    code, area: largest.area, shape: { type: 'MultiPolygon' as const, coordinates: rings.map((ring) => [ring]) }, middle: geoCentroid({ type: 'Polygon', coordinates: [largest.ring] }),
  }];
}).sort((one, other) => other.area - one.area);
const lines = geoGraticule10();

type Asked = {
  counts: Readonly<Record<string, number>>;
  attacks?: readonly string[] | undefined;
  onPick?: ((country: string) => void) | undefined;
  unit?: readonly [string, string];
};

function Drawing({
  width, height, tip, round, counts, attacks = [], onPick, unit = ['pedido', 'pedidos'], step,
  onScale,
}: Asked & {
  width: number;
  height: number;
  tip: Tip;
  round: boolean;
  step: { by: number; id: number };
  onScale: (end: { least: boolean; most: boolean }) => void;
}) {
  const picture = useRef<SVGSVGElement>(null);
  const moved = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);
  const [view, setView] = useState(zoomIdentity);
  const [turn, setTurn] = useState<[number, number]>([48, 10]);
  const [size, setSize] = useState(1);
  useEffect(() => {
    const node = select(picture.current!);
    if (round) {
      node.call(drag<SVGSVGElement, unknown>().on('drag', ({ dx, dy }: { dx: number; dy: number }) => {
        setTurn(([longitude, latitude]) => [longitude + dx * 0.35, Math.max(-80, Math.min(80, latitude - dy * 0.35))]);
      }));
      return () => { node.on('.drag', null); };
    }
    const own = zoom<SVGSVGElement, unknown>().scaleExtent([1, 8]).translateExtent([[0, 0], [width, height]])
      // On a phone the finger scrolls the page.
      .filter((event: Event) => !('touches' in event) || (event as TouchEvent).touches.length > 1)
      .on('zoom', ({ transform }: { transform: typeof zoomIdentity }) => setView(transform));
    moved.current = own;
    node.call(own);
    return () => { node.on('.zoom', null); };
  }, [round, width, height]);
  const applied = useRef(step.id);
  useEffect(() => {
    // A change of view draws again, and must not repeat the last press.
    if (step.id === applied.current) return;
    applied.current = step.id;
    if (round) setSize((former) => Math.max(1, Math.min(4, former * step.by)));
    else if (moved.current) select(picture.current!).call(moved.current.scaleBy, step.by);
  }, [step.id]);
  const near = round ? size : view.k;
  useEffect(() => onScale({ least: near <= 1, most: near >= (round ? 4 : 8) }), [near, round]);
  const projection = useMemo(() => {
    if (round) {
      const globe = geoOrthographic().fitExtent([[6, 6], [width - 6, height - 6]], { type: 'Sphere' });
      return globe.scale(globe.scale() * size).rotate([turn[0], -turn[1]]);
    }
    return geoNaturalEarth1().fitExtent([[4, 4], [width - 4, height - 4]], { type: 'MultiPolygon', coordinates: lands.flatMap(({ shape }) => shape.coordinates) });
  }, [round, width, height, turn, size]);
  const draw = geoPath(projection);
  const most = Math.max(1, ...Object.values(counts));
  const radius = scaleSqrt([0, most], [0, Math.min(26, height / 9)]);
  const seen = ({ middle }: Land) => !round || geoDistance(middle, [-turn[0], turn[1]]) < Math.PI / 2;
  const words = (code: string) => <><strong>{countryOf(code === '-' ? null : code)}</strong><br />{counts[code] ? many(counts[code], unit[0], unit[1]) : 'Nada daqui'}{attacks.includes(code) ? <><br /><span className="text-bad">Tem origem de ataque</span></> : null}</>;
  return (
    <svg ref={picture} width={width} height={height} aria-hidden="true" className={round ? 'cursor-grab active:cursor-grabbing' : undefined}>
      <defs><radialGradient id="sea"><stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.14} /><stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.03} /></radialGradient></defs>
      <g transform={round ? undefined : view.toString()}>
        {round ? <path d={draw({ type: 'Sphere' }) ?? ''} fill="url(#sea)" stroke="var(--border)" /> : null}
        <path d={draw(lines) ?? ''} fill="none" stroke="var(--border)" strokeWidth={0.5 / view.k} opacity={0.6} />
        {lands.map((land) => {
          const count = counts[land.code] ?? 0;
          const outline = draw(land.shape);
          return outline ? (
            <path
              key={`${land.code}${land.area}`}
              d={outline}
              fill={count === 0 ? 'var(--muted)' : `color-mix(in oklab, var(--chart-1) ${Math.round(25 + 60 * (Math.log1p(count) / Math.log1p(most)))}%, var(--muted))`}
              stroke="var(--card)"
              strokeWidth={0.7 / view.k}
              className={count > 0 && onPick ? 'cursor-pointer' : undefined}
              onPointerMove={(event) => tip.show(event, words(land.code))}
              onPointerOut={tip.hide}
              onClick={count > 0 && onPick ? () => onPick(land.code) : undefined}
            />
          ) : null;
        })}
        {lands.filter((land) => (counts[land.code] ?? 0) > 0 && seen(land)).map((land) => {
          const [x, y] = projection(land.middle) ?? [0, 0];
          const long = Math.max(2.5, radius(counts[land.code]!)) / view.k;
          const color = attacks.includes(land.code) ? 'var(--bad)' : 'var(--chart-2)';
          return (
            <g key={land.code} transform={`translate(${x} ${y})`} pointerEvents="none">
              {attacks.includes(land.code) ? <circle r={long} fill="none" stroke={color} strokeWidth={1.5 / view.k} className="pulse" /> : null}
              <circle r={long} fill={color} fillOpacity={0.35} stroke={color} strokeWidth={1.2 / view.k} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** Where the requests come from: a flat map that grows, or a globe that turns. */
export default function WorldMap(asked: Asked & { least?: number }) {
  const [round, setRound] = useState(false);
  const [step, setStep] = useState({ by: 1, id: 0 });
  // At its end a button would do nothing, so it is off (040/FR-032).
  const [end, setEnd] = useState({ least: true, most: false });
  return (
    <Stage
      label="Mapa dos países. A lista tem os mesmos números."
      least={asked.least ?? 170}
      tools={(
        <>
          <Button variant="outline" size="icon-xs" aria-label="Aproximar" disabled={end.most} onClick={() => setStep(({ id }) => ({ by: 1.6, id: id + 1 }))}><Plus aria-hidden="true" /></Button>
          <Button variant="outline" size="icon-xs" aria-label="Afastar" disabled={end.least} onClick={() => setStep(({ id }) => ({ by: 1 / 1.6, id: id + 1 }))}><Minus aria-hidden="true" /></Button>
          <Button variant="outline" size="icon-xs" aria-label={round ? 'Ver como mapa' : 'Ver como globo'} onClick={() => setRound(!round)}>{round ? <Flat aria-hidden="true" /> : <Globe aria-hidden="true" />}</Button>
        </>
      )}
    >
      {(size) => <Drawing key={String(round)} {...asked} {...size} round={round} step={step} onScale={setEnd} />}
    </Stage>
  );
}
