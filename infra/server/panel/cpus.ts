import type { Database } from 'bun:sqlite';
import type History from './history.ts';
import { keptDays } from './history.ts';
import PanelSchema from './schema.ts';

export type CpuCounter = { id: string; busy: number; idle: number; topology: string };
export type CpuSample = { boot: string; cpus: CpuCounter[] };
export interface CpuSource { read(): Promise<CpuSample> }
export type LogicalCpuView = {
  id: string;
  historyKey: string;
  percent: number | null;
  since: number;
  lastAt: number;
  endedAt: number | null;
  state: 'warming' | 'current' | 'reset' | 'offline';
};
export type CpusView = { cpus: LogicalCpuView[]; average: number | null };

type Epoch = {
  epoch: number; boot: string; logical: string; topology: string;
  since: number; lastAt: number; endedAt: number | null;
};
type Previous = { epoch: number; busy: number; idle: number };
const day = 86_400_000;
const schema = `CREATE TABLE IF NOT EXISTS cpu_epoch (
  epoch INTEGER PRIMARY KEY AUTOINCREMENT, boot TEXT NOT NULL, logical TEXT NOT NULL,
  topology TEXT NOT NULL, since INTEGER NOT NULL, lastAt INTEGER NOT NULL, endedAt INTEGER);
CREATE INDEX IF NOT EXISTS cpu_epoch_active ON cpu_epoch (logical) WHERE endedAt IS NULL;`;

/** 040/FR-018: a persisted epoch keeps CPU history apart across boots, removal and resets. */
export default class Cpus {
  readonly #file: Database;

  readonly #history: History;

  readonly #source: CpuSource;

  readonly #before = new Map<string, Previous>();

  constructor(file: Database, history: History, source: CpuSource) {
    this.#file = file;
    this.#history = history;
    this.#source = source;
    new PanelSchema(file).migrate('cpu-history', 1, () => file.exec(schema));
  }

  async read(at: number): Promise<CpusView> {
    const sample = await this.#source.read();
    const current = new Map<string, { percent: number | null; state: LogicalCpuView['state'] }>();
    const measures: Record<string, number | null> = {};
    let busySum = 0;
    let totalSum = 0;
    let complete = true;
    this.#file.transaction(() => {
      const open = this.#file.query<Epoch, []>('SELECT * FROM cpu_epoch WHERE endedAt IS NULL').all();
      open.forEach((epoch) => {
        if (epoch.boot !== sample.boot || !sample.cpus.some((cpu) => cpu.id === epoch.logical)) {
          this.#end(epoch, at);
        }
      });
      sample.cpus.forEach((cpu) => {
        const former = this.#before.get(cpu.id);
        let epoch = open.find((each) => each.boot === sample.boot && each.logical === cpu.id);
        const reset = former && epoch?.epoch === former.epoch
          && (cpu.busy < former.busy || cpu.idle < former.idle);
        if (epoch && (epoch.topology !== cpu.topology || reset)) {
          this.#end(epoch, at);
          epoch = undefined;
        }
        if (!epoch) {
          const made = this.#file.query(`INSERT INTO cpu_epoch
            (boot, logical, topology, since, lastAt) VALUES (?, ?, ?, ?, ?)`)
            .run(sample.boot, cpu.id, cpu.topology, at, at);
          epoch = {
            epoch: Number(made.lastInsertRowid),
            boot: sample.boot,
            logical: cpu.id,
            topology: cpu.topology,
            since: at,
            lastAt: at,
            endedAt: null,
          };
        }
        const busy = former?.epoch === epoch.epoch ? cpu.busy - former.busy : null;
        const idle = former?.epoch === epoch.epoch ? cpu.idle - former.idle : null;
        const total = busy === null || idle === null ? 0 : busy + idle;
        const percent = busy === null || total <= 0 ? null : (busy / total) * 100;
        if (percent === null || busy === null) {
          complete = false;
        } else {
          busySum += busy;
          totalSum += total;
        }
        this.#file.query('UPDATE cpu_epoch SET lastAt = ? WHERE epoch = ?').run(at, epoch.epoch);
        this.#before.set(cpu.id, { epoch: epoch.epoch, busy: cpu.busy, idle: cpu.idle });
        const key = `cpu.logical.${epoch.epoch}`;
        current.set(key, { percent, state: (percent !== null && 'current') || (reset && 'reset') || 'warming' });
        measures[key] = percent;
      });
      this.#file.query('DELETE FROM cpu_epoch WHERE endedAt < ?').run(at - keptDays * day);
    })();
    this.#history.keep(at, measures);
    const cpus = this.#file.query<Epoch, []>('SELECT * FROM cpu_epoch ORDER BY logical, epoch DESC').all()
      .map((epoch): LogicalCpuView => {
        const historyKey = `cpu.logical.${epoch.epoch}`;
        return {
          id: epoch.logical,
          historyKey,
          since: epoch.since,
          lastAt: epoch.lastAt,
          endedAt: epoch.endedAt,
          ...(current.get(historyKey) ?? { percent: null, state: 'offline' }),
        };
      });
    return { cpus, average: complete && totalSum > 0 ? (busySum / totalSum) * 100 : null };
  }

  #end(epoch: Epoch, at: number): void {
    this.#file.query('UPDATE cpu_epoch SET endedAt = ? WHERE epoch = ?').run(at, epoch.epoch);
    this.#before.delete(epoch.logical);
  }
}
