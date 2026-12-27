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
      expect(read(`files/xnurse-${name}.service`)).toContain(`pm2 start /opt/xnurse/current/infra/server/pm2/${name}.config.cjs`);
    });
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
    (['api', 'site'] as const).forEach((name) => {
      const seconds = Number(/^TimeoutStopSec=(\d+)$/mu.exec(read(`files/xnurse-${name}.service`))?.[1]);
      expect(app(name).kill_timeout).toBeGreaterThan(limit);
      expect(seconds * 1000).toBeGreaterThan(app(name).kill_timeout);
    });
  });

  it('035/AC-016.1 hands the waiting connections of a closing instance to the others', () => {
    expect(read('files/sysctl.conf')).toMatch(/^net\.ipv4\.tcp_migrate_req = 1$/mu);
  });
});
