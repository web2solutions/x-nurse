import { expect, it } from 'bun:test';
import Guard from '../../../infra/server/panel/guard.ts';

const kernel = (v4: readonly string[] = [], v6: readonly string[] = []): string => JSON.stringify({
  nftables: [
    {
      set: {
        family: 'inet', table: 'f2b-table', name: 'addr-set-test', type: 'ipv4_addr', elem: v4,
      },
    },
    {
      set: {
        family: 'inet', table: 'f2b-table', name: 'addr6-set-test', type: 'ipv6_addr', elem: v6,
      },
    },
  ],
});
const from = (tickets: string, nft = kernel(), nftCode = 0) => new Guard(async (command) => {
  if (command[0] === '/usr/sbin/nft') {
    return command.includes('ruleset') ? { code: nftCode, text: nft } : {
      code: 0,
      text: JSON.stringify({
        nftables: [{
          set: {
            family: 'inet', table: 'xnurse_guard', name: command.at(-1), elem: [],
          },
        }],
      }),
    };
  }
  return { code: 0, text: tickets };
});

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
  expect(await from('[]').banned()).toEqual([]);
  expect(await from("[{'sshd': []}]").banned()).toEqual([]);
});

it('040/FR-017 AC-020.1 retains exact addresses and rule names from either valid quote format', async () => {
  const guard = from(
    JSON.stringify([{ sshd: ['2001:db8::1'] }, { 'xnurse-panel': ['192.0.2.7'] }]),
    kernel(['192.0.2.7'], ['2001:db8::1']),
  );
  expect(await guard.banned()).toEqual([
    { network: '2001:db8::1', until: null, by: 'sshd' },
    { network: '192.0.2.7', until: null, by: 'xnurse-panel' },
  ]);
});

it('040/FR-017 AC-017.1 recovers a failed source without remembering a fabricated empty result', async () => {
  let available = false;
  const guard = new Guard(async (command) => (command[0] === '/usr/sbin/nft'
    ? { code: 0, text: kernel(['192.0.2.7']) } : {
      code: available ? 0 : 1,
      text: available ? "[{'sshd': ['192.0.2.7']}]" : 'ERROR unavailable',
    }));
  await expect(guard.banned()).rejects.toThrow('fail2ban');
  available = true;
  expect(await guard.banned()).toEqual([{ network: '192.0.2.7', until: null, by: 'sshd' }]);
});

it('040/FR-017 AC-019.1 refuses a complete reading after an unban leaves an orphaned kernel rule', async () => {
  const guard = from('[]', kernel(['203.0.113.8']));
  expect(await guard.open('203.0.113.8')).toBe(false);
  await expect(guard.banned()).rejects.toThrow('diverg');
});

it('040/FR-017 AC-017.1 refuses missing or unreadable kernel enforcement evidence', async () => {
  await expect(from("[{'sshd': ['192.0.2.7']}]").banned()).rejects.toThrow('diverg');
  await expect(from('[]', '{}').banned()).rejects.toThrow('kernel');
  await expect(from('[]', kernel(), 1).banned()).rejects.toThrow('kernel');
});

it('040/FR-017 AC-017.1 compares exact normalized prefixes and ignores duplicate rule membership', async () => {
  const tickets = JSON.stringify([
    { sshd: ['192.0.2.7/32', '2001:0DB8:0000:0000::1', '2001:db8:abcd::1/64'] },
    { panel: ['192.0.2.7/32'] },
  ]);
  const guard = from(tickets, kernel(['192.0.2.7'], ['2001:db8::1', '2001:db8:abcd::/64']));
  expect(await guard.banned()).toHaveLength(4);
  const changedPrefix = from("[{'sshd': ['2001:db8::/64']}]", kernel([], ['2001:db8::/65']));
  await expect(changedPrefix.banned()).rejects.toThrow('diverg');
});
