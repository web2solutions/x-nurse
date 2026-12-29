// 040/AC-019.1, T-012: real nftables and fail2ban, only inside a disposable network namespace.
import assert from 'node:assert/strict';
import {
  mkdtempSync, mkdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Guard from '../panel/guard.ts';

assert.notEqual(
  readlinkSync('/proc/self/ns/net'),
  readlinkSync('/proc/1/ns/net'),
  'Run this drill through unshare --net, never in the server network namespace.',
);
const directory = mkdtempSync(path.join(tmpdir(), 'xnurse-guard-open-'));
const socket = path.join(directory, 'fail2ban.sock');
const recorded: string[][] = [];
const run = async (command: readonly string[]) => {
  const child = Bun.spawn([...command], { stdout: 'pipe', stderr: 'pipe' });
  const [code, stdout, stderr] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ]);
  return { code, text: `${stdout}${stderr}` };
};
const checked = async (command: readonly string[]) => {
  const result = await run(command);
  assert.equal(result.code, 0, `${command.join(' ')}: ${result.text}`);
  return result.text;
};
const f2b = ['/usr/bin/fail2ban-client', '-s', socket];
const guard = new Guard(async (command) => {
  recorded.push([...command]);
  return run(command[0] === '/usr/bin/fail2ban-client'
    ? [...f2b, ...command.slice(1)] : command);
});
const nft = ['/usr/sbin/nft'];
const add = (set: string, address: string) => checked([
  ...nft, 'add', 'element', 'inet', 'xnurse_guard', set, `{ ${address} timeout 60s }`,
]);
const contains = async (set: string, address: string) => (
  (await run([...nft, 'get', 'element', 'inet', 'xnurse_guard', set, `{ ${address} }`])).code === 0
);

try {
  mkdirSync(path.join(directory, 'filter.d'));
  symlinkSync('/etc/fail2ban/action.d', path.join(directory, 'action.d'));
  writeFileSync(path.join(directory, 'probe.log'), '');
  writeFileSync(path.join(directory, 'filter.d/probe.conf'), '[Definition]\nfailregex = ^<HOST> denied$\nignoreregex =\n');
  writeFileSync(path.join(directory, 'fail2ban.conf'), `[Definition]
loglevel = ERROR
logtarget = ${directory}/fail2ban.log
socket = ${socket}
pidfile = ${directory}/fail2ban.pid
dbfile = None
`);
  writeFileSync(path.join(directory, 'jail.conf'), `[DEFAULT]
backend = polling
bantime = 3600
findtime = 600
maxretry = 1
[probe]
enabled = true
filter = probe
logpath = ${directory}/probe.log
action = nftables-multiport[name=probe, port="80,443", protocol=tcp]
`);
  await checked([...nft, '-f', path.join(import.meta.dir, '../files/guard.nft')]);
  await checked([...f2b, '-c', directory, '-p', `${directory}/fail2ban.pid`, '-x', 'start']);
  await checked([...f2b, 'ping']);

  await add('closed4', '203.0.113.7');
  await checked([...f2b, 'set', 'probe', 'banip', '203.0.113.7']);
  assert.equal(await guard.open('203.0.113.7'), true, 'Both real IPv4 enforcement sources reopen.');
  assert.equal(await contains('closed4', '203.0.113.7'), false);
  assert.equal((await checked([...f2b, 'banned'])).includes('203.0.113.7'), false);
  assert.deepEqual(await guard.banned(), [], 'Empty tickets and empty kernel sets agree.');

  await add('closed6', '2001:db8::1');
  await checked([...f2b, 'set', 'probe', 'banip', '2001:db8::1']);
  assert.equal(await guard.open('2001:db8::1'), true, 'An exact IPv6 address reopens.');
  assert.equal(await contains('closed6', '2001:db8::1'), false);

  await add('closed6', '2001:db8:1::/64');
  const before = recorded.length;
  assert.equal(await guard.open('2001:db8:1::1'), false, 'A host cannot reopen its containing group.');
  assert.equal(recorded.slice(before).some((command) => command.includes('delete')), false);
  assert.equal(await contains('closed6', '2001:db8:1::/64'), true);
  assert.equal(await guard.open('2001:db8:1::/64'), true, 'The exact group can reopen.');
  assert.equal(await contains('closed6', '2001:db8:1::/64'), false);
  assert.equal(await guard.open('203.0.113.7'), true, 'Already-open state is verified.');

  await checked([...f2b, 'set', 'probe', 'banip', '203.0.113.8']);
  await checked([...f2b, 'set', 'probe', 'action', 'nftables-multiport', 'actionunban', '/usr/bin/false']);
  assert.equal(await guard.open('203.0.113.8'), false, 'An orphaned fail2ban kernel rule is not open.');
  assert.equal((await checked([...f2b, 'banned'])).includes('203.0.113.8'), false);
  await assert.rejects(guard.banned(), /diverg/u);
  await checked([...nft, 'get', 'element', 'inet', 'f2b-table', 'addr-set-probe', '{ 203.0.113.8 }']);

  const unreadable = new Guard((command) => run([
    '/usr/bin/setpriv', '--reuid=nobody', '--regid=nogroup', '--init-groups', ...command,
  ]));
  assert.equal(await unreadable.open('203.0.113.7'), false, 'A real kernel permission failure is not success.');
  await checked([...f2b, 'stop']);
  assert.equal(await guard.open('203.0.113.7'), false, 'A stopped fail2ban cannot confirm an opening.');
  await Bun.write(Bun.stdout, `${JSON.stringify({
    criterion: '040/AC-019.1', realNftables: true, realFail2ban: true, cases: 10, passed: true,
  })}\n`);
} finally {
  await run([...f2b, 'stop']);
  rmSync(directory, { recursive: true, force: true });
}
