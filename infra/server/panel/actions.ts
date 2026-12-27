/** What the panel may ask of the server (035/AC-017.3). There is no other, and no free text. */
export const actionNames = [
  'reload-api', 'reload-site', 'stop-api', 'stop-site', 'start-api', 'start-site',
  'return', 'update-on', 'update-off',
] as const;

export type ActionName = (typeof actionNames)[number];

/** These leave visitors without a service, or change the version: they ask for a new code. */
export const guardedActions: readonly ActionName[] = ['stop-api', 'stop-site', 'return'];

export const isAction = (value: unknown): value is ActionName => (
  (actionNames as readonly unknown[]).includes(value)
);

const lib = '/usr/local/lib/xnurse';
// A release and an action never run together: both hold this lock.
const alone = ['/usr/bin/flock', '-n', '-E', '75', '/run/xnurse-release.lock'];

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
  // The owner confirmed it with a code, so a former version with another Bun may stop the product.
  return: [[`${lib}/release.sh`, 'return', '--stop']],
  'update-on': [[`${lib}/update.sh`, 'on']],
  'update-off': [[`${lib}/update.sh`, 'off']],
};
