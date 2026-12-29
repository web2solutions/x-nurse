import { describe, expect, it } from 'bun:test';
import { atlasOutline } from './atlas-men';
import atlasOrgans from './atlas-organs';
import {
  STRAND_LIMIT, bodySystems, chainPoints, curtainPoints, curtainRadius, dropHeight, frontOf,
  ganttOf, isBehind, muscles, pourPlaces, systemLabels, systemViews, womanViews, turnTo,
  wallColumns, wallPlaces,
} from './scene-layout';

const span = (values: number[]) => Math.max(...values) - Math.min(...values);

describe('scene layout (005/FR-028)', () => {
  it('places one bead per residue without two beads in the same place', () => {
    [2, 15, 40, 41, 191].forEach((count) => {
      const points = chainPoints(count);
      expect(points).toHaveLength(count);
      const places = points.map((point) => point.map((n) => n.toFixed(3)).join());
      expect(new Set(places).size).toBe(count);
    });
    expect(chainPoints(0)).toEqual([]);
  });

  it('keeps a long chain compact enough to fit the stage', () => {
    const long = chainPoints(191);
    expect(span(long.map(([x]) => x))).toBeLessThan(20);
    expect(span(long.map(([, y]) => y))).toBeLessThan(20);
  });

  it('hangs strands around a hoop, the first in front, and cuts a long one', () => {
    const [short, long] = curtainPoints([3, 191]);
    expect(short).toHaveLength(3);
    expect(long).toHaveLength(STRAND_LIMIT);
    expect(short?.[0]?.[2]).toBeCloseTo(curtainRadius(2));
    expect(long?.[0]?.[2]).toBeCloseTo(-curtainRadius(2));
    expect(short?.[1]?.[1]).toBeLessThan(short?.[0]?.[1] ?? 0);
    expect(curtainPoints([])).toEqual([]);
    expect(curtainPoints([2])[0]?.[0]?.[0]).toBe(0);
  });

  it('keeps the strands apart whatever their number', () => {
    [2, 3, 57, 300].forEach((count) => {
      const [first, second] = curtainPoints(Array.from({ length: count }, () => 1));
      const [a, b] = [first?.[0] ?? [0, 0, 0], second?.[0] ?? [0, 0, 0]];
      expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(0.85);
    });
  });

  it('turns the shorter way and reads back the figure in front', () => {
    Array.from({ length: 9 }, (_, index) => index).forEach((index) => {
      expect(frontOf(turnTo(0.4, index, 9), 9)).toBe(index);
      expect(Math.abs(turnTo(0.4, index, 9) - 0.4)).toBeLessThanOrEqual(Math.PI + 1e-9);
    });
    expect(Math.abs(turnTo(7, 0, 1) - 7)).toBeLessThanOrEqual(Math.PI);
    expect(frontOf(1, 0)).toBe(0);
  });
});

describe('walls and jars (005/FR-029)', () => {
  it('uses more columns on a wide stage than on a narrow one', () => {
    const wide = wallColumns(24, 2, 'ampoule');
    const narrow = wallColumns(24, 0.6, 'ampoule');
    expect(wide).toBeGreaterThan(narrow);
    expect(narrow).toBeGreaterThanOrEqual(1);
    expect(wallColumns(0, 2, 'jar')).toBe(1);
    expect(wallColumns(6, 3, 'jar')).toBe(6);
  });

  it('centers the rows and gives each figure its own place', () => {
    const places = wallPlaces(6, 3, 'jar');
    expect(places).toHaveLength(6);
    expect(places.reduce((sum, [x]) => sum + x, 0)).toBeCloseTo(0);
    expect(places.reduce((sum, [, y]) => sum + y, 0)).toBeCloseTo(0);
    expect(places[0]![1]).toBeGreaterThan(places[3]![1]);
    expect(new Set(places.map(String)).size).toBe(6);
  });

  it('fills the jar from the bottom, inside its glass', () => {
    const places = pourPlaces(51);
    expect(places).toHaveLength(51);
    expect(places.every(([x, , z]) => Math.hypot(x, z) < 1.2)).toBe(true);
    expect(places[0]![1]).toBe(0);
    expect(places[50]![1]).toBeGreaterThan(places[10]![1]);
  });

  it('drops, touches, bounces once and rests', () => {
    expect(dropHeight(-1)).toBe(1);
    expect(dropHeight(0.6)).toBe(0);
    expect(dropHeight(0.8)).toBeGreaterThan(0);
    expect(dropHeight(0.8)).toBeLessThan(0.2);
    expect(dropHeight(2)).toBe(0);
  });
});

describe('the body (005/FR-036)', () => {
  it('gives every system a name, its organs, and a view inside the body', () => {
    bodySystems.forEach((system) => {
      expect(systemLabels[system]).toBeTruthy();
      ([['men', systemViews], ['women', womanViews]] as const).forEach(([sex, views]) => {
        expect(atlasOrgans[sex][system].length).toBeGreaterThan(2);
        const [middle, half] = views[system] ?? [0, 1.6];
        expect(middle + half).toBeLessThan(1.9);
        expect(middle - half).toBeGreaterThan(-1.8);
      });
    });
  });

  it('names the organs of each sex, and none of the other one (005/AC-036.4)', () => {
    const { men, women } = atlasOrgans;
    expect(women.reproductive).toEqual(expect.arrayContaining(['Ovários', 'Útero', 'Tubas uterinas']));
    expect(men.reproductive).toEqual(expect.arrayContaining(['Pênis', 'Próstata', 'Testículos']));
    expect(men.reproductive.filter((name) => women.reproductive.includes(name))).toEqual([]);
  });

  it('starts the Gantt on the published numbers and leaves an unnumbered mark off that axis', () => {
    const chart = ganttOf([
      { label: '4 a 6 semanas', text: 'O peso começa a cair.', span: { from: 4, to: 6, unit: 'semana' } },
      { label: 'poucos dias', text: 'O apetite baixa.', span: null },
    ]);
    expect(chart.start).toBe(4);
    expect(chart.end).toBe(6);
    expect(chart.rows[0]).toEqual({
      kind: 'span', from: 4, to: 6, mark: false,
    });
    expect(chart.rows[1]).toEqual({ kind: 'untimed' });
    expect(ganttOf([{ label: 'primeira semana', text: 'Sem número.' }]).rows)
      .toEqual([{ kind: 'untimed' }]);
    expect(ganttOf([{ label: '4 semanas', text: 'Um ponto.', span: { from: 4, to: 4, unit: 'semana' } }]).rows)
      .toEqual([{
        kind: 'span', from: 4, to: 4, mark: true,
      }]);
  });

  it('draws each training group on the side it is seen from', () => {
    muscles.forEach((muscle) => {
      expect(atlasOutline[isBehind(muscle) ? 'back' : 'front'][muscle]).toMatch(/^M[\d. ]+L[\d. MLZ]+Z$/u);
    });
  });
});
