import { expect, it, spyOn } from 'bun:test';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as files from 'node:fs/promises';
import Processes from '../../../infra/server/panel/processes.ts';

const pid = 4242;
const stat = (started: number, used: number, name = 'worker') => {
  const fields = Array.from({ length: 22 }, () => '0');
  fields[0] = 'S'; fields[1] = '1'; fields[11] = String(used);
  fields[17] = '1'; fields[19] = String(started); fields[21] = '20';
  return `${pid} (${name}) ${fields.join(' ')}`;
};
const fixture = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'panel-process-'));
  const directory = path.join(root, String(pid));
  mkdirSync(directory);
  const write = (name: string, value: string) => writeFileSync(path.join(directory, name), value);
  write('cmdline', 'first\0--password=first-private-value\0');
  write('status', 'Uid:\t0\t0\t0\t0\n');
  write('cgroup', '0::/system.slice/first.service\n');
  write('environ', 'EXAMPLE_KEY=environment-must-stay-private\0');
  return { root, write };
};

it('040/FR-005 refreshes exec metadata at the same PID/start without reading or exposing its environment', async () => {
  const { root, write } = fixture();
  let now = 10_000;
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const reads = spyOn(files, 'readFile');
  try {
    write('stat', stat(100, 20));
    const processes = new Processes(1_000_000, root);
    const first = (await processes.list())[0]!;
    now += 1000;
    // An exec can retain both the PID/start identity and the executable basename.
    write('stat', stat(100, 30));
    write('cmdline', 'example-new-command\0--password=second-private-value\0');
    write('status', 'Uid:\t424242\t424242\t424242\t424242\n');
    write('cgroup', '0::/system.slice/second.service\n');
    const second = (await processes.list())[0]!;
    expect(second.pid).toBe(first.pid);
    expect(second.startedAt).toBe(first.startedAt);
    expect(second.name).toBe(first.name);
    expect(second.command).toContain('example-new-command');
    expect(second.command).toContain('[hidden]');
    expect(second.user).toBe('424242');
    expect(second.unit).toBe('second.service');
    expect(second.cpuPercent).toBe(10);
    expect(JSON.stringify([first, second])).not.toMatch(/first-private-value|second-private-value|environment-must-stay-private/u);
    // A new executable name is another ordinary update, not a new kernel process identity.
    now += 1000;
    write('stat', stat(100, 40, 'sleep'));
    expect((await processes.list())[0]).toMatchObject({
      pid, name: 'sleep', startedAt: first.startedAt, cpuPercent: 10,
    });
    expect(reads.mock.calls.some(([name]) => (
      typeof name === 'string' && name.endsWith('/cmdline')))).toBe(true);
    expect(reads.mock.calls.some(([name]) => (
      typeof name === 'string' && name.endsWith('/environ')))).toBe(false);
  } finally {
    reads.mockRestore(); clock.mockRestore(); rmSync(root, { recursive: true, force: true });
  }
});

it('040/FR-005 starts a reused PID CPU observation at zero instead of borrowing the old process counter', async () => {
  const { root, write } = fixture();
  let now = 10_000;
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  try {
    const processes = new Processes(1_000_000, root);
    write('stat', stat(100, 10));
    const first = (await processes.list())[0]!;
    now += 1000;
    write('stat', stat(200, 100_000));
    const reused = (await processes.list())[0]!;
    expect(reused.pid).toBe(first.pid);
    expect(reused.startedAt).not.toBe(first.startedAt);
    expect(reused.cpuPercent).toBe(0);
    now += 1000;
    write('stat', stat(200, 100_050));
    expect((await processes.list())[0]?.cpuPercent).toBe(50);
  } finally { clock.mockRestore(); rmSync(root, { recursive: true, force: true }); }
});
