/**
 * Writes `world.ts` of the page: the outline of each country, as one path of SVG, from the public
 * domain data of
 * Natural Earth in the package `world-atlas` 2.0.2. Usage: bun dev/world.ts countries-110m.json
 */
import path from 'node:path';

type Arc = [number, number][];
type Shape = { type: 'Polygon' | 'MultiPolygon'; arcs: number[][] | number[][][]; id?: string; properties: { name: string } };
type Atlas = {
  arcs: Arc[]; transform: { scale: [number, number]; translate: [number, number] };
  objects: { countries: { geometries: Shape[] } };
};
const [source] = process.argv.slice(2);
if (!source) throw new Error('usage: world.ts countries-110m.json');
const atlas = await Bun.file(source).json() as Atlas;
const { scale, translate } = atlas.transform;
const arcs = atlas.arcs.map((arc) => {
  let [x, y] = [0, 0];
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scale[0] + translate[0], y * scale[1] + translate[1]] as const;
  });
});
/** Two letters of each number of ISO 3166-1, for the countries of the map. */
const letters: Record<string, string> = await Bun.file(path.join(import.meta.dir, 'world-codes.json')).json();
const width = 1000;
const top = 84;
const point = ([longitude, latitude]: readonly [number, number]): [number, number] => [
  Math.round(((longitude + 180) / 360) * width), Math.round(((top - latitude) / 180) * (width / 2)),
];
const ring = (indexes: number[]) => {
  const places = indexes.flatMap((index, place) => {
    const arc = index < 0 ? [...arcs[-1 - index]!].reverse() : arcs[index]!;
    return place === 0 ? arc : arc.slice(1);
  });
  // A country on both sides of the date line stays on the side where it begins, and does not
  // cross the map.
  const east = places.filter(([longitude]) => longitude > 0).length * 2 > places.length;
  const points = places.map(([longitude, latitude]) => point([
    (east && longitude < -90 && 180) || (!east && longitude > 90 && -180) || longitude, latitude,
  ]));
  const clean = points.filter(([x, y], index) => x !== points[index - 1]?.[0]
    || y !== points[index - 1]?.[1]);
  if (clean.length < 4) return '';
  // Steps from the former point are shorter than places.
  const steps = clean.slice(1).map(([x, y], index) => `${x - clean[index]![0]} ${y - clean[index]![1]}`);
  return `M${clean[0]!.join(' ')}l${steps.join(' ').replaceAll(' -', '-')}z`;
};
const lines = atlas.objects.countries.geometries.flatMap(({
  id, type, arcs: list, properties,
}) => {
  if (properties.name === 'Antarctica') return [];
  const polygons = type === 'Polygon' ? [list as number[][]] : list as number[][][];
  // A place without a code is drawn, and never has a count.
  return [`  ['${letters[id ?? ''] ?? '-'}', '${polygons.flat().map(ring).join('')}'],`];
});
await Bun.write(path.join(import.meta.dir, '../client/components/drawings/world.ts'), `/** Made by \`dev/world.ts\` from Natural Earth (public domain). Do not edit. */
export const worldBox = '0 0 ${width} 392';
export const world: readonly (readonly [code: string, outline: string])[] = [
${lines.join('\n')}
];
`);
