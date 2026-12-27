import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import ApiConfig from '../../../apps/api/src/api-config.ts';
import IsolatedServices from './isolated-services.ts';

const root = path.resolve(import.meta.dir, '../../..');
const site = 'http://127.0.0.1:3100';
const base = {
  DATABASE_URL: 'postgres://x',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 1).toString('base64'),
  HEALTH_FIELD_KEYS: 'k1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: site,
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

describe('settings of the browser suites (XNU-411)', () => {
  it('ignores a mail queue and a site that the developer configured', () => {
    const inherited = {
      ...base,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '25',
      MAIL_FROM: 'owner@example.test',
      SECURITY_MAIL_TO: 'owner@example.test',
      SITE_INTERNAL_URL: 'http://127.0.0.1:9999',
    };
    expect(new ApiConfig(inherited)).toMatchObject({ mail: { mode: 'smtp' }, siteInternalOrigins: ['http://127.0.0.1:9999'] });
    const isolated = new ApiConfig({ ...inherited, ...IsolatedServices.of(site) });
    expect(isolated.mail).toMatchObject({ mode: 'mailpit', url: 'http://mail.test' });
    expect(isolated.siteInternalOrigins).toEqual([site]);
  });

  it('covers every suite that starts an API from the inherited environment', () => {
    const files = [
      ...readdirSync(root).filter((name) => /^playwright.*\.config\.ts$/u.test(name)),
      ...readdirSync(path.join(root, 'e2e'), { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.spec.ts')).map((name) => path.join('e2e', name)),
    ];
    const starting = files.filter((name) => {
      const text = readFileSync(path.join(root, name), 'utf8');
      return text.includes('tooling.api(') && text.includes('...process.env');
    });
    expect(starting.length).toBeGreaterThanOrEqual(6);
    starting.forEach((name) => {
      const text = readFileSync(path.join(root, name), 'utf8');
      expect([name, /\.\.\.process\.env,\s+\.\.\.IsolatedServices\.of\(origins\.site\),/u.test(text)])
        .toEqual([name, true]);
    });
  });
});
