import { expect, it } from 'bun:test';
import {
  mkdtempSync, rmSync, statSync, writeFileSync, appendFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import TailFile from '../../../infra/server/panel/tail-file.ts';

it('040/AC-019.2 resumes an existing checkpoint as historical before judging new traffic', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'tail-recovery-'));
  try {
    const name = path.join(directory, 'requests.log');
    writeFileSync(name, 'first\nsecond\n');
    const tail = new TailFile(name, 100, { inode: statSync(name).ino, offset: 6 }, true);
    expect(await tail.lines()).toEqual(['second']);
    expect(tail.historical).toBe(true);
    appendFileSync(name, 'third\n');
    expect(await tail.lines()).toEqual(['third']);
    expect(tail.historical).toBe(false);
  } finally { rmSync(directory, { recursive: true }); }
});

it('040/AC-019.2 retries the same uncommitted bytes without restarting the reader', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'tail-retry-'));
  try {
    const name = path.join(directory, 'requests.log');
    writeFileSync(name, 'first\nsecond\n');
    const tail = new TailFile(name, 100, undefined, true);
    const saved = tail.place;
    const uncommitted = await tail.lines();
    tail.retry(saved);
    expect(await tail.lines()).toEqual(uncommitted);
    expect(tail.historical).toBe(true);
    expect(await tail.lines()).toEqual([]);
    appendFileSync(name, 'third\n');
    expect(await tail.lines()).toEqual(['third']);
    expect(tail.historical).toBe(false);
  } finally { rmSync(directory, { recursive: true }); }
});
