import { expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import TrafficLog from '../../../infra/server/panel/traffic.ts';

it('040/AC-017.1 refuses a missing traffic source instead of reporting a current zero', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'traffic-source-'));
  try {
    const name = path.join(directory, 'traffic.log');
    const log = new TrafficLog(name);
    await expect(log.read()).rejects.toThrow('A fonte de tráfego do nginx não está disponível.');
    writeFileSync(name, '');
    await expect(log.read()).resolves.toBeUndefined();
    rmSync(name);
    await expect(log.read()).rejects.toThrow('A fonte de tráfego do nginx não está disponível.');
  } finally { rmSync(directory, { recursive: true }); }
});
