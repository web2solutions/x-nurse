import { expect, it } from 'bun:test';
import Guard from '../../../infra/server/panel/guard.ts';

const address = '203.0.113.7';
const state = (options: {
  own?: string[]; banned?: string[]; deleteFails?: boolean; unbanFails?: boolean;
  nftRead?: string; banRead?: string; unreadable?: boolean; kernelUnbanFails?: boolean;
  kernelRead?: string;
} = {}) => {
  let own = options.own ?? [address];
  let banned = options.banned ?? [address];
  const kernelType = banned.some((rule) => rule.includes(':')) ? 'ipv6_addr' : 'ipv4_addr';
  let kernelBanned = [...banned];
  const calls: string[][] = [];
  const guard = new Guard(async (command) => {
    calls.push([...command]);
    if (command[0] === '/usr/sbin/nft' && command.includes('list')) {
      if (command.includes('ruleset')) {
        return {
          code: 0,
          text: options.kernelRead ?? JSON.stringify({
            nftables: [{
              set: {
                family: 'inet',
                table: 'f2b-table',
                name: 'addr-set-sshd',
                type: kernelType,
                elem: kernelBanned,
              },
            }],
          }),
        };
      }
      return {
        code: options.unreadable ? 1 : 0,
        text: options.nftRead ?? JSON.stringify({
          nftables: [{
            set: {
              family: 'inet',
              table: 'xnurse_guard',
              name: command.at(-1),
              elem: own.map((rule) => {
                const [ip, prefix] = rule.split('/');
                return prefix === undefined ? ip : {
                  elem: { val: { prefix: { addr: ip, len: Number(prefix) } }, timeout: 3600 },
                };
              }),
            },
          }],
        }),
      };
    }
    if (command[0] === '/usr/sbin/nft') {
      if (!options.deleteFails) own = [];
      return { code: options.deleteFails ? 1 : 0, text: '' };
    }
    if (command[1] === 'unban') {
      if (!options.unbanFails) banned = [];
      if (!options.unbanFails && !options.kernelUnbanFails) kernelBanned = [];
      return { code: options.unbanFails ? 1 : 0, text: '1' };
    }
    return {
      code: options.unreadable ? 1 : 0,
      text: options.banRead ?? `[{'sshd': [${banned.map((rule) => `'${rule}'`).join(', ')}]}]`,
    };
  });
  return { guard, calls };
};

it('040/AC-019.1 confirms both firewall and fail2ban before reopening (XNU-533, T-012)', async () => {
  const { guard, calls } = state();
  expect(await guard.open(address)).toBe(true);
  expect(calls.some((command) => command.includes('delete'))).toBe(true);
  expect(calls.filter((command) => command.includes('list'))).toHaveLength(4);
  expect(calls.filter((command) => command.includes('banned'))).toHaveLength(2);
});

it('040/AC-019.1 refuses false success when either enforcement source remains closed', async () => {
  expect(await state({ deleteFails: true }).guard.open(address)).toBe(false);
  expect(await state({ unbanFails: true }).guard.open(address)).toBe(false);
  expect(await state({ kernelUnbanFails: true }).guard.open(address)).toBe(false);
});

it('040/AC-019.1 accepts an already-open origin only after successful state reads', async () => {
  const { guard } = state({
    own: [], banned: [], deleteFails: true, unbanFails: true,
  });
  expect(await guard.open(address)).toBe(true);
});

it('040/AC-019.1 fails closed on inaccessible or malformed enforcement evidence', async () => {
  expect(await state({ unreadable: true }).guard.open(address)).toBe(false);
  expect(await state({ nftRead: '{}' }).guard.open(address)).toBe(false);
  expect(await state({ kernelRead: '{}' }).guard.open(address)).toBe(false);
  expect(await state({ banRead: 'ERROR connection failed' }).guard.open(address)).toBe(false);
  expect(await new Guard(async () => { throw new Error('unavailable'); }).open(address)).toBe(false);
});

it('040/AC-019.1 never expands a bare IPv6 reopening into its containing /64', async () => {
  const { guard, calls } = state({ own: ['2001:db8::/64'], banned: [] });
  expect(await guard.open('2001:db8::1')).toBe(false);
  expect(calls.filter((command) => command.includes('delete'))).toHaveLength(0);
  expect(calls.some((command) => command.includes('2001:db8::/64'))).toBe(false);
});

it('040/AC-019.1 opens an exact IPv6 address or /64 without widening it', async () => {
  const exact = state({ own: ['2001:db8::1'], banned: ['2001:db8::1'] });
  expect(await exact.guard.open('2001:db8::1')).toBe(true);
  expect(exact.calls.find((command) => command.includes('delete'))?.at(-1)).toBe('{ 2001:db8::1 }');
  expect(await state({ own: ['2001:db8::/64'], banned: [] }).guard.open('2001:db8::/64')).toBe(true);
  expect(await state({ own: [], banned: ['2001:db8::/64'], unbanFails: true }).guard.open('2001:db8::1')).toBe(false);
});

it('040/AC-019.1 never removes a broader fail2ban group while opening one address', async () => {
  const { guard, calls } = state({ own: [], banned: ['2001:db8::/64'] });
  expect(await guard.open('2001:db8::1')).toBe(false);
  expect(calls.some((command) => command.includes('unban') || command.includes('delete'))).toBe(false);
  const mixed = state({ own: [], banned: ['2001:db8::1', '2001:db8::/64'] });
  expect(await mixed.guard.open('2001:db8::1')).toBe(false);
  expect(mixed.calls.some((command) => command.includes('unban'))).toBe(false);
});

it('040/AC-019.1 rejects unapproved ranges and injection before privileged commands', async () => {
  const { guard, calls } = state();
  expect(await guard.open('203.0.113.7; reboot')).toBe(false);
  expect(await guard.open('203.0.113.0/24')).toBe(false);
  expect(await guard.open('2001:db8::/32')).toBe(false);
  expect(calls).toEqual([]);
});
