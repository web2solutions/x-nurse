import { Database } from 'bun:sqlite';

// Test data only. The panel drill runs this inside its disposable Linux server, never a release.
const [, , filename, permission] = process.argv;
if (!filename || permission !== '--isolated-panel-lab') {
  throw new Error('An explicit SQLite file and --isolated-panel-lab are required.');
}
const file = new Database(filename, { strict: true });
try {
  const cpus = file.query<{ epoch: number; logical: string }, []>(
    'SELECT epoch, logical FROM cpu_epoch WHERE endedAt IS NULL ORDER BY epoch',
  ).all();
  if (cpus.length === 0) throw new Error('The real agent has not observed any logical CPU.');
  const minute = 60_000;
  const end = Math.floor(Date.now() / minute) * minute;
  const from = end - 300 * minute;
  const first = cpus[0];
  const second = cpus[1];
  if (!first) throw new Error('No CPU identity exists.');
  const insert = file.query('INSERT OR REPLACE INTO minute VALUES (?, ?, ?, ?)');
  file.transaction(() => {
    Array.from({ length: 300 }, (_, index) => {
      const cpu = index % 2 === 0 ? first : second ?? first;
      insert.run(`cpu.logical.${cpu.epoch}`, from + index * minute, 25, 75);
      return index;
    });
    cpus.forEach(({ epoch }) => file.query('UPDATE cpu_epoch SET since = min(since, ?) WHERE epoch = ?').run(from, epoch));
  })();
  process.stdout.write(JSON.stringify({
    keys: cpus.map(({ epoch }) => `cpu.logical.${epoch}`),
    ids: cpus.map(({ logical }) => logical),
    from,
    to: end,
    seeded: 300,
  }));
} finally {
  file.close();
}
