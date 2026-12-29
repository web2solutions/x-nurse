import { useState } from 'react';
import { sum } from 'd3-array';
import { sankey, sankeyLinkHorizontal, type SankeyGraph } from 'd3-sankey';
import { decimal, whole } from '../../words.ts';
import Stage from './stage.tsx';

export type FlowNode = { key: string; name: string; color: string; href?: string };
export type FlowLink = { source: string; target: string; value: number };
type Node = FlowNode;
type Link = { source: string; target: string; value: number };

/** From where to where, in several steps. The width is the count. Pointing at a part shows only its way. */
export default function Flow({ nodes, links, label }: {
  nodes: readonly FlowNode[];
  links: readonly FlowLink[];
  label: string
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const total = sum(links.filter(({ source }) => !links.some(({ target }) => target === source)), ({ value }) => value);
  return (
    <Stage label={label} least={220}>
      {({ width, height, tip }) => {
        const graph: SankeyGraph<Node, Link> = sankey<Node, Link>().nodeId(({ key }) => key).nodeWidth(10).nodePadding(
          Math.min(12, height / 26),
        )
          // The square root keeps a small way in sight beside a large one.
          .extent([[2, 4], [width - 2, height - 4]])({
            nodes: nodes.map((each) => ({ ...each })),
            links: links.map((each) => ({
              ...each,
              value: Math.sqrt(each.value),
            })),
          });
        const real = new Map(links.map(({ source, target, value }) => [`${source}>${target}`, value]));
        const keyOf = (end: unknown) => (end as Node).key;
        const countOf = (key: string) => Math.max(
          sum(links.filter(({ source }) => source === key), ({ value }) => value),
          sum(links.filter(({ target }) => target === key), ({ value }) => value),
        );
        const draw = sankeyLinkHorizontal<Node, Link>();
        return (
          <svg width={width} height={height}>
            <g fill="none" aria-hidden="true">
              {graph.links.map((link) => {
                const [from, to] = [keyOf(link.source), keyOf(link.target)];
                const count = real.get(`${from}>${to}`) ?? 0;
                const on = chosen === null || chosen === from || chosen === to;
                return (
                  <path
                    key={`${from}>${to}`}
                    d={draw(link) ?? ''}
                    stroke={(link.target as unknown as Node).color}
                    strokeWidth={Math.max(1, link.width ?? 1)}
                    strokeOpacity={on ? 0.38 : 0.07}
                    className="transition-[stroke-opacity] hover:[stroke-opacity:0.75]"

                    onPointerMove={(event) => tip.show(event, <>
                      {(link.source as unknown as Node).name} →{' '}
                      {(link.target as unknown as Node).name}
                      <br />
                      <strong>{whole(count)}</strong> · {decimal((count / Math.max(1, total)) * 100, 1)}%</>)}
                    onPointerOut={tip.hide}
                  />
                );
              })}
            </g>
            {graph.nodes.map(({
              key, name, color, href, x0 = 0, x1 = 0, y0 = 0, y1 = 0,
            }) => {
              const left = x0 < width / 2;
              // A narrow drawing has space for a short name only. The description of the link has all of it.
              const narrow = width < 480;
              const words = narrow && name.length > 11 ? `${name.slice(0, 10)}…` : name;
              const drawing = (
                <g onPointerEnter={() => setChosen(key)} onPointerLeave={() => setChosen(null)}>
                  <rect x={x0} y={y0} width={x1 - x0} height={Math.max(2, y1 - y0)} rx={2} fill={color} />
                  <text x={left ? x1 + 6 : x0 - 6} y={(y0 + y1) / 2} dy="0.35em" textAnchor={left ? 'start' : 'end'} className="fill-foreground text-[11px]" paintOrder="stroke" stroke="var(--card)" strokeWidth={3} opacity={narrow && y1 - y0 < 11 ? 0 : 1}>{words}{narrow ? null : <tspan className="fill-muted-foreground"> {whole(countOf(key))}</tspan>}</text>
                </g>
              );
              return href ? <a key={key} href={href} aria-description={`${name}: ${whole(countOf(key))}`}>{drawing}</a> : <g key={key}>{drawing}</g>;
            })}
          </svg>
        );
      }}
    </Stage>
  );
}
