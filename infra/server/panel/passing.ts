import type { Asked } from './origins.ts';
import { siteNames } from './nginx-settings.ts';

/**
 * What answered a request: files that nginx hands out alone, a program behind it, or nginx
 * itself.
 */
export type PassingPart = 'pages' | 'app' | 'office' | 'api' | 'nginx';
export type PassingSum = { requests: number; failed: number; averageMs: number };
/** The requests of the last minutes, counted one by one from the log of nginx (040/FR-025). */
export type PassingView = {
  minutes: number;
  /** The different addresses that asked. */
  visitors: number;
  parts: Record<PassingPart, PassingSum>;
  /** For each host: what was handed out from files, asked of a program, or ended in nginx. */
  hosts: Record<string, HostPassing>;
};
export type HostPassing = { files: number; program: number; alone: number };

const sliceMs = 10_000;
export const windowMinutes = 5;
const parts: readonly PassingPart[] = ['pages', 'app', 'office', 'api', 'nginx'];
type Sum = { requests: number; failed: number; timed: number; totalMs: number };
type Slice = {
  sums: Map<PassingPart, Sum>; visitors: Set<string>; hosts: Map<string, HostPassing>;
};

/** nginx writes the time of the program behind it only when it asked one, so no guess is needed. */
export function partOf({
  host, path, status, serviceMs,
}: Pick<Asked, 'host' | 'path' | 'status' | 'serviceMs'>): PassingPart {
  // Only the API stands behind a public name: the pages of the site are files (035/FR-016).
  if (serviceMs !== null) {
    return 'api';
  }
  // A file that nginx could not hand out is a failure of that file, and not a refusal.
  if (status >= 300 && status < 500 && status !== 304) {
    return 'nginx';
  }
  if (host === siteNames.office) {
    return 'office';
  }
  if (host !== siteNames.site) {
    return 'nginx';
  }
  return /^\/app(?:\/|$)/u.test(path) ? 'app' : 'pages';
}

export type PassingRequest = Pick<Asked, 'at' | 'address' | 'host' | 'path' | 'status' | 'ms' | 'serviceMs'>;

export default class Passing {
  readonly #slices = new Map<number, Slice>();

  take(asked: readonly PassingRequest[], now: number): void {
    const names: readonly string[] = Object.values(siteNames);
    asked.forEach((each) => {
      if (now - each.at >= windowMinutes * 60_000 || !names.includes(each.host.replace(/^www\./u, ''))) {
        return;
      }
      const time = Math.floor(each.at / sliceMs);
      const slice = this.#slices.get(time) ?? {
        sums: new Map(), visitors: new Set(), hosts: new Map(),
      };
      const part = partOf(each);
      const sum = slice.sums.get(part) ?? {
        requests: 0, failed: 0, timed: 0, totalMs: 0,
      };
      // A live stream lasts as long as its page, which says nothing about the speed.
      const live = each.status === 101;
      slice.sums.set(part, {
        requests: sum.requests + 1,
        failed: sum.failed + (each.status >= 500 ? 1 : 0),
        timed: sum.timed + (live ? 0 : 1),
        totalMs: sum.totalMs + (live ? 0 : each.ms),
      });
      slice.visitors.add(each.address);
      const host = each.host.replace(/^www\./u, '');
      const served = slice.hosts.get(host) ?? { files: 0, program: 0, alone: 0 };
      const how = (each.serviceMs !== null && 'program') || (part === 'nginx' && 'alone') || 'files';
      slice.hosts.set(host, { ...served, [how]: served[how] + 1 });
      this.#slices.set(time, slice);
    });
  }

  view(now: number): PassingView {
    const oldest = Math.floor(now / sliceMs) - (windowMinutes * 60_000) / sliceMs;
    [...this.#slices.keys()].filter((time) => time <= oldest)
      .forEach((time) => this.#slices.delete(time));
    const slices = [...this.#slices.values()];
    return {
      minutes: windowMinutes,
      visitors: new Set(slices.flatMap(({ visitors }) => [...visitors])).size,
      parts: Object.fromEntries(parts.map((part) => {
        const sums = slices.flatMap(({ sums: all }) => all.get(part) ?? []);
        const total = (key: keyof Sum) => sums.reduce((all, sum) => all + sum[key], 0);
        return [part, {
          requests: total('requests'),
          failed: total('failed'),
          averageMs: total('timed') === 0 ? 0 : total('totalMs') / total('timed'),
        }];
      })) as Record<PassingPart, PassingSum>,
      hosts: Object.fromEntries(Object.values(siteNames).map((host) => {
        const all = slices.flatMap(({ hosts }) => hosts.get(host) ?? []);
        const total = (key: keyof HostPassing) => all.reduce((sum, one) => sum + one[key], 0);
        return [host, { files: total('files'), program: total('program'), alone: total('alone') }];
      })),
    };
  }
}
