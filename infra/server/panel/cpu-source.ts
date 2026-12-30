import { readFile } from 'node:fs/promises';
import type { CpuCounter, CpuSample, CpuSource } from './cpus.ts';

/** Linux's numbered counters identify logical CPUs; no physical topology is inferred. */
export default class LinuxCpuSource implements CpuSource {
  #boot: string | null = null;

  #ids = '';

  /** The description changes only with the processors, and it is long: it is read once. */
  #topology: ReadonlyMap<string, string> = new Map();

  async read(): Promise<CpuSample> {
    const stat = await readFile('/proc/stat', 'utf8');
    const ids = [...stat.matchAll(/^cpu\d+\s/gmu)].map(([id]) => id.trim()).join(',');
    if (this.#boot === null) {
      const boot = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim();
      if (!/^[\da-f-]{36}$/iu.test(boot)) {
        throw new Error('The host boot identity is unavailable.');
      }
      this.#boot = boot;
    }
    if (ids !== this.#ids) {
      this.#topology = LinuxCpuSource.topology(await readFile('/proc/cpuinfo', 'utf8'));
      this.#ids = ids;
    }
    return { boot: this.#boot, cpus: LinuxCpuSource.parse(stat, this.#topology) };
  }

  static topology(info: string): ReadonlyMap<string, string> {
    return new Map<string, string>(info.split(/\n\s*\n/u).flatMap((block) => {
      const fields = new Map(block.split('\n').flatMap((line) => {
        const match = /^([^:]+):\s*(.*)$/u.exec(line);
        return match ? [[match[1]?.trim() ?? '', match[2]?.trim() ?? ''] as const] : [];
      }));
      const processor = fields.get('processor');
      return processor && /^\d+$/u.test(processor) ? [[`cpu${processor}`, JSON.stringify([
        fields.get('physical id') ?? null, fields.get('core id') ?? null,
        fields.get('model name') ?? fields.get('CPU implementer') ?? null,
      ])] as const] : [];
    }));
  }

  static parse(stat: string, topology: ReadonlyMap<string, string>): CpuCounter[] {
    const cpus = stat.split('\n').flatMap((line): CpuCounter[] => {
      const match = /^(cpu\d+)\s+(.+)$/u.exec(line);
      if (!match) {
        return [];
      }
      const id = match[1] ?? '';
      // Guest and guest_nice are already included in user and nice respectively.
      const times = (match[2] ?? '').trim().split(/\s+/u).slice(0, 8).map(Number);
      if (times.length < 4 || times.some((value) => !Number.isSafeInteger(value) || value < 0)) {
        throw new Error('The logical CPU counters are invalid.');
      }
      const idle = (times[3] ?? 0) + (times[4] ?? 0);
      return [{
        id,
        idle,
        busy: times.reduce((sum, value) => sum + value, 0) - idle,
        topology: topology.get(id) ?? 'not exposed',
      }];
    });
    if (cpus.length === 0) {
      throw new Error('No logical CPU counters were exposed by the host.');
    }
    return cpus;
  }
}
