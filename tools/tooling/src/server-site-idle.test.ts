// 035/FR-016: the program that makes the public pages ends when nothing asks for it.
import { describe, expect, it } from 'bun:test';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

type Options = {
  seconds: number; busy: () => boolean; end: () => void; tickMs?: number; clock?: () => number;
};
const idleExit = createRequire(import.meta.url)('../../../infra/server/pm2/idle-exit.cjs') as (
  options: Options,
) => (response: EventEmitter) => void;

function program() {
  const state = { now: 0, busy: false, ended: 0 };
  const opened = idleExit({
    seconds: 120,
    tickMs: 1,
    clock: () => state.now,
    busy: () => state.busy,
    end: () => { state.ended += 1; },
  });
  const after = async (seconds: number) => {
    state.now += seconds * 1000;
    await Bun.sleep(15);
    return state.ended;
  };
  return { state, opened, after };
}

describe('idle exit of the site (035/FR-016, T-014)', () => {
  it('ends once, two minutes after the last request', async () => {
    const { opened, after } = program();
    expect(await after(119)).toBe(0);
    const response = new EventEmitter();
    opened(response);
    response.emit('close');
    expect(await after(119)).toBe(0);
    expect(await after(1)).toBe(1);
    expect(await after(600)).toBe(1);
  });

  it('stays while a request is open, however long it takes', async () => {
    const { opened, after } = program();
    const response = new EventEmitter();
    opened(response);
    expect(await after(600)).toBe(0);
    response.emit('close');
    expect(await after(119)).toBe(0);
    expect(await after(1)).toBe(1);
  });

  it('stays while pages are being made, and ends when they are', async () => {
    const { state, after } = program();
    state.busy = true;
    expect(await after(600)).toBe(0);
    state.busy = false;
    expect(await after(0)).toBe(1);
  });
});
