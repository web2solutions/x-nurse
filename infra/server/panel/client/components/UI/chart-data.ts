import type { Point } from '../../../history.ts';

/** 040/AC-003.3: exact values and the union of instants, shared by every chart-table page. */
export default class ChartData {
  readonly times: readonly number[];

  readonly #values = new Map<string, Map<number, Point>>();

  constructor(series: readonly { key: string; points: readonly Point[] }[]) {
    const times = new Set<number>();
    series.forEach(({ key, points }) => {
      this.#values.set(key, new Map(points.map((point) => {
        times.add(point[0]);
        return [point[0], point];
      })));
    });
    this.times = [...times].sort((left, right) => left - right);
  }

  at(key: string, when: number): Point | null {
    return this.#values.get(key)?.get(when) ?? null;
  }

  pages(size: number): number {
    return Math.max(1, Math.ceil(this.times.length / size));
  }

  page(wanted: number, size: number): number[] {
    const page = Math.max(0, Math.min(wanted, this.pages(size) - 1));
    const end = this.times.length - page * size;
    return this.times.slice(Math.max(0, end - size), end).reverse();
  }
}
