import { copy } from './copy';

export type SourceHostRow = {
  host: string;
  url: string;
};

export type SourceHostGroup<Row extends SourceHostRow> = {
  host: string;
  rows: Row[];
};

/** Groups console source rows by origin. Hosts sort alphabetically; URLs keep list order. */
export default class SourceHostGroups<Row extends SourceHostRow> {
  public constructor(private readonly rows: readonly Row[]) {}

  public groups(): SourceHostGroup<Row>[] {
    const buckets = new Map<string, Row[]>();
    this.rows.forEach((row) => {
      const host = SourceHostGroups.hostOf(row);
      const current = buckets.get(host);
      if (current === undefined) {
        buckets.set(host, [row]);
        return;
      }
      current.push(row);
    });
    return [...buckets.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([host, grouped]) => ({ host, rows: grouped }));
  }

  public static pageCount(count: number): string {
    if (count === 1) {
      return '1 página';
    }
    return `${count} páginas`;
  }

  public static hostOf(row: SourceHostRow): string {
    if (row.host !== '') {
      return row.host;
    }
    try {
      const parsed = new URL(row.url);
      if (parsed.host !== '') {
        return parsed.host;
      }
    } catch {
      // A URL with no host uses the Portuguese missing-origin label.
    }
    return copy.noOriginHost;
  }
}
