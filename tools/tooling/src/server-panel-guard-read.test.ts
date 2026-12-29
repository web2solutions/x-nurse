import { expect, it } from 'bun:test';
import Guard from '../../../infra/server/panel/guard.ts';

it('040/FR-017 AC-017.1 refuses a failed fail2ban read instead of returning zero bans', async () => {
  const guard = new Guard(async () => ({ code: 1, text: 'ERROR Failed to access socket path' }));
  await expect(guard.banned()).rejects.toThrow('fail2ban');
});

it('040/FR-017 AC-017.1 rejects malformed or invalid successful provider output', async () => {
  const invalid = ['ERROR', '{}', "[{'sshd': ['not-an-address']}]", "[{'unexpected jail': []}]"];
  await Promise.all(invalid.map(async (text) => {
    const guard = new Guard(async () => ({ code: 0, text }));
    await expect(guard.banned()).rejects.toThrow('fail2ban');
  }));
});

it('040/FR-017 AC-017.1 distinguishes a verified empty list from a failed reading', async () => {
  expect(await new Guard(async () => ({ code: 0, text: '[]' })).banned()).toEqual([]);
  expect(await new Guard(async () => ({ code: 0, text: "[{'sshd': []}]" })).banned()).toEqual([]);
});

it('040/FR-017 AC-020.1 retains exact addresses and rule names from either valid quote format', async () => {
  const guard = new Guard(async () => ({
    code: 0,
    text: JSON.stringify([{ sshd: ['2001:db8::1'] }, { 'xnurse-panel': ['192.0.2.7'] }]),
  }));
  expect(await guard.banned()).toEqual([
    { network: '2001:db8::1', until: null, by: 'sshd' },
    { network: '192.0.2.7', until: null, by: 'xnurse-panel' },
  ]);
});

it('040/FR-017 AC-017.1 recovers a failed source without remembering a fabricated empty result', async () => {
  let available = false;
  const guard = new Guard(async () => ({
    code: available ? 0 : 1,
    text: available ? "[{'sshd': ['192.0.2.7']}]" : 'ERROR unavailable',
  }));
  await expect(guard.banned()).rejects.toThrow('fail2ban');
  available = true;
  expect(await guard.banned()).toEqual([{ network: '192.0.2.7', until: null, by: 'sshd' }]);
});
