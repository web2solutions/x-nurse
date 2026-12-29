import { hierarchy, treemap, treemapSquarify } from 'd3-hierarchy';
import { decimal } from '../../words.ts';
import Stage from './stage.tsx';

export type Tile = {
  key: string;
  name: string;
  value: number;
  color: string;
  note?: string;
  href?: string;
  onOpen?: () => void;
  on?: boolean
};
type Branch = { children: readonly Tile[] };

/** Parts of one whole as areas, for many parts of very different sizes. */
export default function Treemap({
  tiles, format, label, least = 160,
}: { tiles: readonly Tile[]; format: (value: number) => string; label: string; least?: number }) {
  return (
    <Stage label={label} least={least}>
      {({ width, height, tip }) => {
        const root = hierarchy<Branch | Tile>({ children: tiles }).sum((each) => ('value' in each ? Math.max(0, each.value) : 0)).sort((one, other) => (other.value ?? 0) - (one.value ?? 0));
        const total = root.value ?? 1;
        const leaves = treemap<Branch | Tile>().size([width, height]).paddingInner(3).round(true)
          .tile(treemapSquarify.ratio(1.4))(root).leaves();
        return leaves.filter(({ data }) => 'key' in data).map((leaf) => {
          const data = leaf.data as Tile;
          const [wide, tall] = [leaf.x1 - leaf.x0, leaf.y1 - leaf.y0];
          if (wide < 2 || tall < 2) return null;
          const Tag = data.href ? 'a' : 'button';
          return (
            <Tag
              key={data.key}
              {...(data.href ? { href: data.href } : { type: 'button' as const, onClick: data.onOpen })}
              aria-label={wide > 54 && tall > 42 ? undefined : `${data.name}: ${format(data.value)}`}
              aria-pressed={data.href || data.on === undefined ? undefined : data.on}
              className={`absolute overflow-hidden rounded-md p-1.5 text-left text-foreground no-underline transition-all duration-300 hover:brightness-125 motion-reduce:transition-none ${data.on ? 'ring-2 ring-ring' : ''} ${data.href || data.onOpen ? 'cursor-pointer' : 'cursor-default'}`}
              style={{
                left: leaf.x0, top: leaf.y0, width: wide, height: tall, background: `color-mix(in oklab, ${data.color} 45%, var(--card))`,
              }}

              onPointerMove={(event) => tip.show(event, <>
                <strong>{data.name}</strong>
                <br />
                {format(data.value)} · {decimal((data.value / total) * 100, 1)}%
                {data.note ? <><br />{data.note}</> : null}</>)}
              onPointerLeave={tip.hide}
            >
              {wide > 54 && tall > 24 ? <span className="block truncate text-xs font-medium">{data.name}</span> : null}{' '}
              {wide > 54 && tall > 42 ? <span className="block truncate text-xs opacity-80 tabular-nums">{format(data.value)}</span> : null}
            </Tag>
          );
        });
      }}
    </Stage>
  );
}
