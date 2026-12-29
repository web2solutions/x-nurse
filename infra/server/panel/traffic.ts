import { open, stat } from 'node:fs/promises';
import { siteNames } from './nginx-settings.ts';
import type { Traffic } from './views.ts';

const minute = 60_000;
const trafficMinutes = 15;
const longestRead = 2_000_000;
const months = 'JanFebMarAprMayJunJulAugSepOctNovDec';

/** One line of `xnurse.log`. The address of the visitor is not taken. */
export function readRequest(line: string): {
  at: number; host: string; app: boolean; entry: boolean; status: number; bytes: number; ms: number;
} | null {
  const found = /^\S+ \[(\d\d)\/(\w{3})\/(\d{4}):(\d\d:\d\d:\d\d) \+0000\] (\S+) "(.*)" (\d{3}) (\d+) ([\d.]+)$/u
    .exec(line);
  if (!found) {
    return null;
  }
  const [, day, month, year, time, host, asked, status, bytes, seconds] = found;
  const number = String(months.indexOf(month!) / 3 + 1).padStart(2, '0');
  return {
    at: Date.parse(`${year}-${number}-${day}T${time}Z`),
    host: host!,
    app: /^\S+ \/app(\/|$)/u.test(asked!),
    // The same addresses as the narrow limit of api.x-coach.app.conf.
    entry: /^\S+ \/v1\/(?!app\/auth\/session$).*(auth|invit|password|sign-)/u.test(asked!),
    status: Number(status),
    bytes: Number(bytes),
    ms: Number(seconds) * 1000,
  };
}

type Sum = Omit<Traffic, 'averageMs'> & { totalMs: number };
const nothing = (): Sum => ({
  requests: 0,
  refused: 0,
  limited: 0,
  entryLimited: 0,
  tooLarge: 0,
  late: 0,
  failed: 0,
  bytes: 0,
  totalMs: 0,
  slowestMs: 0,
});

/** The last minutes of the log, in sums for each minute and name. No line stays in memory. */
export default class TrafficLog {
  readonly #file: string;

  readonly #sums = new Map<string, { minute: number; host: string; sum: Sum }>();

  #inode = 0;

  #offset = 0;

  #rest = '';

  constructor(file: string) {
    this.#file = file;
  }

  add(text: string): void {
    const lines = `${this.#rest}${text}`.split('\n');
    this.#rest = lines.pop() ?? '';
    lines.forEach((line) => {
      const request = readRequest(line);
      if (!request || !(Object.values(siteNames) as string[]).includes(request.host)) {
        return;
      }
      this.#count(request, request.host);
      if (request.host === siteNames.site) {
        this.#count(request, `${request.host}/${request.app ? 'app' : ''}`);
      }
    });
  }

  #count({
    at, status, bytes, ms, entry,
  }: NonNullable<ReturnType<typeof readRequest>>, host: string): void {
    const time = Math.floor(at / minute);
    const key = `${time} ${host}`;
    const { sum } = this.#sums.get(key) ?? { sum: nothing() };
    // A live stream lasts as long as its page, which says nothing about the speed.
    const lasted = status === 101 ? 0 : ms;
    sum.requests += 1;
    sum.limited += status === 429 ? 1 : 0;
    sum.entryLimited += status === 429 && entry ? 1 : 0;
    sum.tooLarge += status === 413 ? 1 : 0;
    sum.late += status === 504 ? 1 : 0;
    sum.refused += status >= 400 && status < 500 && status !== 429 ? 1 : 0;
    sum.failed += status >= 500 ? 1 : 0;
    sum.bytes += bytes;
    sum.totalMs += lasted;
    sum.slowestMs = Math.max(sum.slowestMs, lasted);
    this.#sums.set(key, { minute: time, host, sum });
  }

  /** Reads what is new. After a rotation it starts at the beginning of the new file. */
  async read(): Promise<void> {
    const found = await stat(this.#file).catch(() => {
      throw new Error('A fonte de tráfego do nginx não está disponível.');
    });
    if (found.ino !== this.#inode || found.size < this.#offset) {
      this.#offset = this.#inode === 0 ? Math.max(0, found.size - longestRead) : 0;
      this.#inode = found.ino;
      this.#rest = '';
    }
    const length = Math.min(found.size - this.#offset, longestRead);
    if (length <= 0) {
      return;
    }
    const file = await open(this.#file);
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, this.#offset);
      this.#offset += bytesRead;
      this.add(buffer.subarray(0, bytesRead).toString('utf8'));
    } finally {
      await file.close();
    }
  }

  of(host: string, now: number): Traffic {
    const oldest = Math.floor(now / minute) - trafficMinutes;
    const total = nothing();
    this.#sums.forEach((entry, key) => {
      if (entry.minute <= oldest) {
        this.#sums.delete(key);
      } else if (entry.host === host) {
        const { sum } = entry;
        total.requests += sum.requests;
        total.limited += sum.limited;
        total.entryLimited += sum.entryLimited;
        total.tooLarge += sum.tooLarge;
        total.late += sum.late;
        total.refused += sum.refused;
        total.failed += sum.failed;
        total.bytes += sum.bytes;
        total.totalMs += sum.totalMs;
        total.slowestMs = Math.max(total.slowestMs, sum.slowestMs);
      }
    });
    const { totalMs, ...rest } = total;
    return { ...rest, averageMs: total.requests === 0 ? 0 : totalMs / total.requests };
  }
}
