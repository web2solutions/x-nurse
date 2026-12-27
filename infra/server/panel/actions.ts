/** What the panel may ask of the server (035/AC-017.3). There is no other, and no free text. */
export const actionNames = [
  'reload-api', 'reload-site', 'stop-api', 'stop-site', 'start-api', 'start-site',
  'release', 'return', 'update-on', 'update-off', 'nginx-reload', 'nginx-settings',
  'queries-reset', 'backup', 'load-stop',
] as const;

export type ActionName = (typeof actionNames)[number];

/** These can leave visitors without a service, so they ask for a new code. */
export const guardedActions: readonly ActionName[] = [
  'stop-api', 'stop-site', 'release', 'return', 'nginx-settings',
];

export const isAction = (value: unknown): value is ActionName => (
  (actionNames as readonly unknown[]).includes(value)
);

const lib = '/usr/local/lib/xnurse';
// A release and an action never run together: both hold this lock.
const alone = ['/usr/bin/flock', '-n', '-E', '75', '/run/xnurse-release.lock'];

/** One statement, as the administrator of the database, by the local socket. */
export const administer = (sql: string, database = 'postgres') => [
  '/usr/bin/setpriv', '--reuid=postgres', '--regid=postgres', '--init-groups',
  '/usr/bin/psql', '--no-psqlrc', '-qtAX', '-d', database, '-c', sql,
];

const service = (name: 'api' | 'site') => ({
  reload: [
    [...alone, `${lib}/instances.sh`, 'reload', name],
    [`${lib}/instances.sh`, 'check'],
  ],
  // systemd waits for the open requests of the service.
  stop: [[...alone, '/usr/bin/systemctl', 'stop', `xnurse-${name}`]],
  start: [[...alone, '/usr/bin/systemctl', 'start', `xnurse-${name}`]],
});

const api = service('api');
const site = service('site');

/** The commands of each action, in order. A failure ends them. */
export const commands: Readonly<Record<ActionName, readonly (readonly string[])[]>> = {
  'reload-api': api.reload,
  'reload-site': site.reload,
  'stop-api': api.stop,
  'stop-site': site.stop,
  'start-api': api.start,
  'start-site': site.start,
  // It takes minutes, so the panel does not wait for its end: the screen follows it.
  release: [[
    '/usr/bin/systemd-run', '--quiet', '--collect', '--unit=xnurse-release-now', `${lib}/update.sh`, 'now',
  ]],
  // The owner confirmed it with a code, so a former version with another Bun may stop the product.
  return: [[`${lib}/release.sh`, 'return', '--stop']],
  'update-on': [[`${lib}/update.sh`, 'on']],
  'update-off': [[`${lib}/update.sh`, 'off']],
  // systemd skips the unit without its settings and says nothing, so they are looked for first.
  backup: [
    ['/usr/bin/test', '-e', '/etc/xnurse/backup.env'],
    [...alone, '/usr/bin/systemctl', 'start', 'xnurse-backup.service'],
  ],
  // The program writes its last result before it ends.
  'load-stop': [['/usr/bin/systemctl', 'stop', 'xnurse-load.service']],
  'queries-reset': [administer('SELECT pg_stat_statements_reset()')],
  'nginx-reload': [['/usr/sbin/nginx', '-tq'], ['/usr/bin/systemctl', 'reload', 'nginx']],
  // The values come after it, once they were checked. The lock is the one of setup.sh.
  'nginx-settings': [[
    '/usr/bin/flock', '-n', '-E', '75', '/run/xnurse-setup.lock',
    '/opt/xnurse/bun/current/bun', `${lib}/panel/nginx-apply.js`, 'apply',
  ]],
};
