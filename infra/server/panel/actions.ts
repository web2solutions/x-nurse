/** What the panel may ask of the server (035/AC-017.3). There is no other, and no free text. */
export const actionNames = [
  'reload-api',
  'reload-site',
  'stop-api',
  'stop-site',
  'start-api',
  'start-site',
  'release',
  'return',
  'update-on',
  'update-off',
  'nginx-reload',
  'nginx-settings',
  'queries-reset',
  'backup',
  'load-stop',
  'restart-cache',
  'restart-mail',
  'restart-guard',
  'restart-data',
  'load-start',
  'ci-start',
  'origin-close',
  'origin-open',
  'mail-reply',
  'mail-send',
  'mail-change',
  'mail-admin',
] as const;

export type ActionName = (typeof actionNames)[number];

/**
 * 040/FR-027: these can leave visitors without a service. The page waits a few seconds before it
 * sends them, so
 * that the owner can cancel.
 */
export const delayedActions: readonly ActionName[] = [
  'stop-api',
  'stop-site',
  'release',
  'return',
  'nginx-settings',
  'load-start',
  'ci-start',
];

export const isAction = (value: unknown): value is ActionName => (
  (actionNames as readonly unknown[]).includes(value));

const lib = '/usr/local/lib/xnurse';
// A release and an action never run together: both hold this lock.
const alone = ['/usr/bin/flock', '-n', '-E', '75', '/run/xnurse-release.lock'];

/** One statement, as the administrator of the database, by the local socket. */
export const administer = (sql: string, database = 'postgres') => [
  '/usr/bin/setpriv',
  '--reuid=postgres',
  '--regid=postgres',
  '--init-groups',
  '/usr/bin/psql',
  '--no-psqlrc',
  '-qtAX',
  '-d',
  database,
  '-c',
  sql,
];

const service = (name: 'api' | 'site', units: readonly string[]) => ({
  reload: [
    [...alone, `${lib}/instances.sh`, 'reload', name],
    // The other service can be stopped, and this one restarts all the same.
    [`${lib}/instances.sh`, 'check', name],
  ],
  // systemd waits for the open requests of the service.
  stop: [[...alone, '/usr/bin/systemctl', 'stop', ...units]],
  start: [[...alone, '/usr/bin/systemctl', 'start', ...units]],
});

const api = service('api', ['xnurse-api']);
// The socket is what keeps the site on. With it, the program starts at once and makes what
// it lacks.
const site = service('site', ['xnurse-site.socket', 'xnurse-site']);

/** The agent does these by itself, with checked values. */
export const ownActions = ['load-start', 'ci-start', 'origin-close', 'origin-open', 'mail-reply', 'mail-send', 'mail-change', 'mail-admin'] as const;
export type OwnAction = (typeof ownActions)[number];
export const isOwn = (name: ActionName): name is OwnAction => (
  (ownActions as readonly string[]).includes(name));

const restart = (unit: string) => [['/usr/bin/systemctl', 'restart', unit]];

/** The commands of each action, in order. A failure ends them. */
export const commands: Readonly<
Record<Exclude<ActionName, OwnAction>, readonly (readonly string[])[]>
> = {
  'reload-api': api.reload,
  'reload-site': site.reload,
  'stop-api': api.stop,
  'stop-site': site.stop,
  'start-api': api.start,
  'start-site': site.start,
  // It takes minutes, so the panel does not wait for its end: the screen follows it.
  release: [
    [
      '/usr/bin/systemd-run',
      '--quiet',
      '--collect',
      '--unit=xnurse-release-now',
      `${lib}/update.sh`,
      'now',
    ],
  ],
  // The owner asked for it by name, so a former version with another Bun may stop the product.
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
  'restart-cache': restart('redis-server'),
  'restart-mail': restart('postfix@-'),
  'restart-guard': restart('fail2ban'),
  'restart-data': restart('xnurse-pg-view'),
  'queries-reset': [administer('SELECT pg_stat_statements_reset()')],
  'nginx-reload': [
    ['/usr/sbin/nginx', '-tq'],
    ['/usr/bin/systemctl', 'reload', 'nginx'],
  ],
  // The values come after it, once they were checked. The lock is the one of setup.sh.
  'nginx-settings': [
    [
      '/usr/bin/flock',
      '-n',
      '-E',
      '75',
      '/run/xnurse-setup.lock',
      '/opt/xnurse/bun/current/bun',
      `${lib}/panel/nginx-apply.js`,
      'apply',
    ],
  ],
};
