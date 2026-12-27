/**
 * The logs that the owner may read (040/FR-015). There is no other, so no path comes from a page.
 */
export const logSources = {
  api: { name: 'API', units: ['xnurse-api.service'] },
  site: { name: 'Site', units: ['xnurse-site.service'] },
  release: { name: 'Deploy', identifiers: ['xnurse-release', 'xnurse-update'] },
  jobs: { name: 'Tarefas', units: ['xnurse-job@*.service', 'xnurse-backup.service'] },
  database: { name: 'PostgreSQL', file: '/var/log/postgresql/postgresql-16-main.log' },
  nginx: { name: 'nginx', file: '/var/log/nginx/error.log' },
  cache: { name: 'Redis', units: ['redis-server.service'] },
  mail: { name: 'E-mail', units: ['postfix@-.service'] },
  guard: { name: 'Proteção', file: '/var/log/fail2ban.log' },
  panel: {
    name: 'Painel',
    units: ['xnurse-panel.service', 'xnurse-panel-agent.service', 'xnurse-panel-outside.service'],
  },
  data: { name: 'pg-view', units: ['xnurse-pg-view.service'] },
  system: {
    name: 'Servidor',
    units: ['ssh.service', 'cron.service', 'systemd-logind.service', 'unattended-upgrades.service'],
  },
} as const;
export type LogSource = keyof typeof logSources;
