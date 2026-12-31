import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  afterEach, describe, expect, it,
} from 'bun:test';

// 035/T-037: the numbers that several files of the server share. The instances themselves run in
// infra/server/test/instances-drill.sh (.github/workflows/server-setup.yml).
type App = {
  name: string; cwd: string; script: string; instances: number; autorestart: boolean;
  kill_timeout: number; increment_var?: string; env: Record<string, string>;
};
type Instances = {
  configuration: (name: 'api' | 'site') => { apps: [App] };
  services: Record<'api' | 'site', { instances: number; port: number }>;
};

const directory = path.resolve('infra/server');
const instances = createRequire(import.meta.url)(path.join(directory, 'pm2/instances.cjs')) as Instances;
const read = (file: string) => readFileSync(path.join(directory, file), 'utf8');
const app = (name: 'api' | 'site') => instances.configuration(name).apps[0];

describe('instances of the product (035/FR-016)', () => {
  afterEach(() => { delete process.env.XNURSE_TRY; });

  it('lists in nginx every address that the instances open', () => {
    const nginx = read('files/nginx/xnurse-upstreams.conf');
    const servers = (upstream: string) => {
      const block = new RegExp(`upstream ${upstream} \\{([^}]*)\\}`, 'u').exec(nginx)?.[1] ?? '';
      return [...block.matchAll(/server 127\.0\.0\.1:(\d+)/gu)].map(([, port]) => Number(port));
    };
    const { api, site } = instances.services;
    // The API shares one port; each site has its own (AC-016.3).
    expect(servers('xnurse_api')).toEqual([api.port]);
    expect(servers('xnurse_site')).toEqual(Array.from({ length: site.instances }, (_, i) => site.port + i));
    expect(app('api').env).toMatchObject({ API_PORT: String(api.port), API_SHARED_PORT: 'on' });
    expect(app('site')).toMatchObject({ increment_var: 'PORT', env: { PORT: String(site.port) } });
  });

  it('never repeats a POST on another instance', () => {
    expect(read('files/nginx/xnurse-proxy.conf')).toMatch(/^proxy_next_upstream error timeout;$/mu);
  });

  it('starts from the link that a release moves, and never from a release', () => {
    (['api', 'site'] as const).forEach((name) => {
      expect(app(name).cwd).toBe('/opt/xnurse/current');
      expect(app(name).script).toBe(`/opt/xnurse/current/infra/server/pm2/${name}.cjs`);
    });
    expect(read('files/xnurse-api.service'))
      .toContain('pm2 start /opt/xnurse/current/infra/server/pm2/api.config.cjs');
    expect(read('files/xnurse-site.service'))
      .toMatch(/^ExecStart=\/opt\/xnurse\/bun\/current\/bun \/opt\/xnurse\/current\/infra\/server\/pm2\/site\.cjs$/mu);
  });

  it('035/FR-016 starts the site only when somebody asks for its pages (T-014)', () => {
    const [socket, proxy, program] = ['socket', 'proxy.service', 'service']
      .map((kind) => read(`files/xnurse-site${kind === 'proxy.service' ? '-' : '.'}${kind}`));
    // The API keeps the address it always used.
    expect(socket).toMatch(new RegExp(`^ListenStream=127\\.0\\.0\\.1:${instances.services.site.port}$`, 'mu'));
    const [, port] = /^Environment=.* PORT=(\d+) /mu.exec(program!)!;
    expect(proxy).toContain(`systemd-socket-proxyd 127.0.0.1:${port}`);
    expect(program).toContain(`sport = :${port}`);
    expect(proxy).toMatch(/^BindsTo=xnurse-site\.service$/mu);
    expect(program).toContain('SITE_IDLE_EXIT_SECONDS=120');
    expect(program).toMatch(/^Restart=on-failure$/mu);
    // Only the socket starts with the server.
    expect(program).not.toContain('[Install]');
    expect(program).not.toContain('bin/pm2');
    // The setup knows the former unit of a server by the program it runs.
    expect(read('setup.sh')).toContain("grep -qs 'bin/pm2' \"$unit\"");
  });

  it('035/AC-006.1 tries a release alone, on a port of its own, and once', () => {
    process.env.XNURSE_TRY = '/opt/xnurse/releases/next';
    expect(app('api')).toMatchObject({
      name: 'api-try',
      cwd: '/opt/xnurse/releases/next',
      instances: 1,
      autorestart: false,
      env: { API_PORT: '9788', API_SHARED_PORT: 'off' },
    });
    // 039/FR-002: its site makes the pages with its own API.
    expect(app('site')).toMatchObject({
      name: 'site-try',
      env: { PORT: '4100', API_ORIGIN: 'http://127.0.0.1:9788', SITE_PAGES_TRIAL: 'on' },
    });
    delete process.env.XNURSE_TRY;
    expect(app('site').env).toEqual({ PORT: '3100' });
  });

  it('waits from the inside out: the server, then PM2, then systemd', () => {
    const source = readFileSync('apps/api/src/elysia-server.ts', 'utf8');
    const limit = Number(/stopLimitMs = ([\d_]+);/u.exec(source)?.[1]?.replaceAll('_', ''));
    expect(limit).toBeGreaterThan(0);
    const seconds = Number(/^TimeoutStopSec=(\d+)$/mu.exec(read('files/xnurse-api.service'))?.[1]);
    expect(app('api').kill_timeout).toBeGreaterThan(limit);
    expect(seconds * 1000).toBeGreaterThan(app('api').kill_timeout);
  });

  it('035/AC-016.1 hands the waiting connections of a closing instance to the others', () => {
    expect(read('files/sysctl.conf')).toMatch(/^net\.ipv4\.tcp_migrate_req = 1$/mu);
  });
});
