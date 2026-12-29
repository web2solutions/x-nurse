import { expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Load from '../../../infra/server/panel/load.ts';
import type { LoadRun } from '../../../infra/server/panel/views.ts';

it('040/AC-021.1 opens retained load stages outside the ten recent runs', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'panel-load-evidence-'));
  const file = path.join(dir, 'load.jsonl');
  const runs: LoadRun[] = Array.from({ length: 15 }, (_, index) => ({
    job: '', at: 1000 + index, visitors: 5, seconds: 20, end: 'done', steps: [],
  }));
  writeFileSync(file, `${runs.map((run) => JSON.stringify(run)).join('\n')}\nnot-json\n`);
  const load = new Load({
    file,
    now: () => 2000,
    keys: () => [],
    renew: async () => {},
    start: async () => { throw new Error('Investigation must not start a load'); },
  });
  try {
    expect(load.view().history).toHaveLength(10);
    expect(load.find(1000)).toEqual(runs[0] ?? null);
    expect(load.find(999)).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
