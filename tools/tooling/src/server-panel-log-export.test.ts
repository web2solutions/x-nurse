import {
  afterEach, describe, expect, it,
} from 'bun:test';
import {
  mkdtemp, rm, symlink, writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import LogExport from '../../../infra/server/panel/log-export.ts';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })));
});
const from = Date.parse('2026-12-28T00:00:00Z');
const to = from + 86_400_000;
const ask = () => {
  const found = LogExport.read({
    source: 'database', find: 'needle', level: 'all', from, to,
  }, to);
  if (!found) throw new Error('The real export request must be accepted');
  return found;
};

describe('040/T-020 complete redacted log export', () => {
  it('streams all matching lines beyond a UI page, including compressed rotations', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'xnurse-export-'));
    directories.push(directory);
    const file = path.join(directory, 'database.log');
    const line = (index: number) => `2026-12-28 00:01:00 needle ${index} password=do-not-export user@example.com /test?token=hidden\n`;
    const compressed = Bun.gzipSync(Array.from({ length: 250 }, (_, index) => line(index)).join(''));
    await writeFile(`${file}.2.gz`, compressed);
    await writeFile(`${file}.1`, Array.from({ length: 250 }, (_, index) => line(index + 250)).join(''));
    const long = `2026-12-28 00:01:00 needle ${'x'.repeat(5000)} tail-marker\n`;
    await writeFile(file, `${line(500)}${long}2026-12-29 00:00:00 needle outside\n`);
    const exporter = new LogExport({ database: file });
    const body = await exporter.stream(ask(), new AbortController().signal);
    const text = await new Response(body).text();
    expect(text.match(/needle \d+/gu)).toHaveLength(501);
    expect(text).not.toContain('do-not-export');
    expect(text).not.toContain('user@example.com');
    expect(text).not.toContain('token=hidden');
    expect(text).not.toContain('needle outside');
    expect(text).toContain('tail-marker');
    expect(text).toContain('Exportação concluída');
  });

  it('rejects sources, long ranges, symlinks and malformed filters', async () => {
    expect(LogExport.read({ source: '../../etc/passwd' }, to)).toBeNull();
    expect(LogExport.read({
      source: 'api', find: '', level: 'all', from: 0, to,
    }, to)).toBeNull();
    expect(LogExport.read({
      source: 'api', find: '', level: 'wrong', from, to,
    }, to)).toBeNull();
    const directory = await mkdtemp(path.join(os.tmpdir(), 'xnurse-export-link-'));
    directories.push(directory);
    const file = path.join(directory, 'database.log');
    await writeFile(path.join(directory, 'secret'), 'must-not-be-read');
    await symlink(path.join(directory, 'secret'), file);
    const exporter = new LogExport({ database: file });
    const body = await exporter.stream(ask(), new AbortController().signal);
    const exported = new Response(body).text();
    await expect(exported).rejects.toThrow();
  });

  it('cancels a file export without reading it into one response buffer', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'xnurse-export-cancel-'));
    directories.push(directory);
    const file = path.join(directory, 'database.log');
    await writeFile(file, '2026-12-28 00:01:00 needle\n'.repeat(10_000));
    const stop = new AbortController();
    const body = await new LogExport({ database: file }).stream(ask(), stop.signal);
    const reader = body.getReader();
    const head = await reader.read();
    expect(head.value?.byteLength).toBeLessThan(65_536);
    await reader.cancel();
    expect((await reader.read()).done).toBe(true);
  });
});
