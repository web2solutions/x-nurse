import { describe, expect, it } from 'bun:test';
import ApiConfig from './api-config';

const auth = {
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176/ignored',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 1).toString('base64'),
  HEALTH_FIELD_KEYS: 'k1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

describe('api config', () => {
  it('reads the database, host, port, and origin allowlist', () => {
    const config = new ApiConfig({
      ...auth,
      DATABASE_URL: ' postgres://local ',
      API_HOST: '0.0.0.0',
      API_PORT: '9000',
      ALLOWED_ORIGINS: 'http://a.test, http://b.test,',
    });
    expect(config).toMatchObject({
      databaseUrl: 'postgres://local',
      host: '0.0.0.0',
      port: 9000,
      allowedOrigins: ['http://a.test', 'http://b.test', 'http://127.0.0.1:3100', 'http://127.0.0.1:5176'],
      appOrigin: 'http://127.0.0.1:5176',
      mail: { mode: 'mailpit', url: 'http://mail.test', from: 'no-reply@x-nurse.local' },
    });
    expect(new ApiConfig({ ...auth, DATABASE_URL: 'postgres://x' })).toMatchObject({
      host: '127.0.0.1',
      port: 8788,
      allowedOrigins: ['http://127.0.0.1:3100', 'http://127.0.0.1:5176'],
    });
  });

  it('caps the database connections of one instance (035/FR-016, T-035)', () => {
    const common = { ...auth, DATABASE_URL: 'postgres://x' };
    expect(new ApiConfig(common).databasePoolMax).toBe(5);
    expect(new ApiConfig({ ...common, DATABASE_POOL_MAX: ' ' }).databasePoolMax).toBe(5);
    expect(new ApiConfig({ ...common, DATABASE_POOL_MAX: ' 3 ' }).databasePoolMax).toBe(3);
    expect(new ApiConfig({ ...common, DATABASE_POOL_MAX: '8' }).databasePoolMax).toBe(8);
    ['0', '9', '10', '-1', '2.5', 'many', '1e1', '0x8'].forEach((value) => {
      expect(() => new ApiConfig({ ...common, DATABASE_POOL_MAX: value })).toThrow('DATABASE_POOL_MAX');
    });
  });

  it('035/FR-016 shares its port only when asked', () => {
    const common = { ...auth, DATABASE_URL: 'postgres://x' };
    expect(new ApiConfig(common).sharedPort).toBe(false);
    expect(new ApiConfig({ ...common, API_SHARED_PORT: 'off' }).sharedPort).toBe(false);
    expect(new ApiConfig({ ...common, API_SHARED_PORT: ' on ' }).sharedPort).toBe(true);
    ['true', '1', 'ON'].forEach((value) => {
      expect(() => new ApiConfig({ ...common, API_SHARED_PORT: value })).toThrow('API_SHARED_PORT');
    });
  });

  it('refuses a missing database, a bad port, and a wildcard origin', () => {
    expect(() => new ApiConfig({})).toThrow('DATABASE_URL is required');
    expect(() => new ApiConfig({ DATABASE_URL: 'x', API_PORT: 'abc' })).toThrow('API_PORT');
    expect(() => new ApiConfig({ DATABASE_URL: 'x', ALLOWED_ORIGINS: '*' })).toThrow('wildcard');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', ACCESS_TOKEN_SECRET: 'short' })).toThrow('ACCESS_TOKEN_SECRET');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', APP_ORIGIN: 'nope' })).toThrow('APP_ORIGIN');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', BACKOFFICE_ORIGIN: 'nope' })).toThrow('BACKOFFICE_ORIGIN');
    expect(new ApiConfig({ ...auth, DATABASE_URL: 'x', BACKOFFICE_ORIGIN: 'http://office.test/a' }).backofficeOrigin)
      .toBe('http://office.test');
    expect(new ApiConfig({ ...auth, DATABASE_URL: 'x' }).backofficeOrigin).toBeNull();
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', MAILPIT_URL: '' })).toThrow('MAILPIT_URL');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', OPERATOR_SECRET_KEY: 'c2hvcnQ=' }))
      .toThrow('OPERATOR_SECRET_KEY');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', HEALTH_FIELD_KEYS: '' })).toThrow('HEALTH_FIELD_KEYS');
    expect(() => new ApiConfig({
      ...auth, DATABASE_URL: 'x', HEALTH_FIELD_KEYS: 'k1:c2hvcnQ=',
    })).toThrow('HEALTH_FIELD_KEYS');
    expect(() => new ApiConfig({
      ...auth,
      DATABASE_URL: 'x',
      HEALTH_FIELD_KEYS: 'k1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=,k1:AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=',
    })).toThrow('unique');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', JOB_SECRET: 'short' })).toThrow('JOB_SECRET');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', SITE_URL: 'nope' })).toThrow('SITE_URL');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', SITE_REFRESH_SECRET: 'short' }))
      .toThrow('SITE_REFRESH_SECRET');
    expect(() => new ApiConfig({
      ...auth,
      DATABASE_URL: 'x',
      SITE_REFRESH_SECRET: `${'a'.repeat(32)},${'b'.repeat(32)},${'c'.repeat(32)}`,
    })).toThrow('SITE_REFRESH_SECRET');
    expect(new ApiConfig({
      ...auth,
      DATABASE_URL: 'x',
      SITE_URL: 'http://site.test/path',
      SITE_REFRESH_SECRET: `${'b'.repeat(32)},${'a'.repeat(32)}`,
    })).toMatchObject({
      siteOrigin: 'http://site.test',
      siteRefreshSecrets: ['b'.repeat(32), 'a'.repeat(32)],
    });
    // 002/FR-012: the PTAX endpoint parses and falls back to the official Central Bank URL.
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'x', PTAX_URL: 'nope' })).toThrow('PTAX_URL');
    expect(new ApiConfig({ ...auth, DATABASE_URL: 'x', PTAX_URL: 'http://127.0.0.1:3210/ptax' }))
      .toMatchObject({ ptaxUrl: 'http://127.0.0.1:3210/ptax' });
    expect(new ApiConfig({ ...auth, DATABASE_URL: 'x' })).toMatchObject({
      ptaxUrl: 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo',
    });
  });

  it('parses the health field key ring with the last id sealing new values', () => {
    const config = new ApiConfig({
      ...auth,
      DATABASE_URL: 'postgres://x',
      HEALTH_FIELD_KEYS: 'k1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=, k2:AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=',
    });
    expect(Object.keys(config.healthFieldKeys)).toEqual(['k1', 'k2']);
    expect(config.healthFieldKeys.k1).toHaveLength(32);
    expect(config.healthFieldKeys.k2).toHaveLength(32);
  });

  it('035/FR-009 needs the local queue, a sender, and a security contact in production', () => {
    const production = { ...auth, DATABASE_URL: 'postgres://x', APP_ENV: 'production' };
    const smtp = {
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '25',
      MAIL_FROM: ' no-reply@x-nurse.app ',
      SECURITY_MAIL_TO: ' security@x-nurse.app ',
    };
    expect(new ApiConfig({ ...production, ...smtp }).mail).toEqual({
      mode: 'smtp',
      host: '127.0.0.1',
      port: 25,
      from: 'no-reply@x-nurse.app',
      securityTo: 'security@x-nurse.app',
    });
    expect(new ApiConfig({ ...production, ...smtp, SMTP_PORT: '' }).mail).toMatchObject({ port: 25 });
    expect(() => new ApiConfig(production)).toThrow('SMTP_HOST');
    expect(() => new ApiConfig({ ...auth, DATABASE_URL: 'postgres://x', NODE_ENV: 'production' }))
      .toThrow('SMTP_HOST');
    ['0', '65536', '2.5', 'smtp'].forEach((port) => {
      expect(() => new ApiConfig({ ...production, ...smtp, SMTP_PORT: port })).toThrow('SMTP_PORT');
    });
    ['', 'nope', 'a b@x.test', 'a@b@c'].forEach((address) => {
      expect(() => new ApiConfig({ ...production, ...smtp, MAIL_FROM: address })).toThrow('MAIL_FROM');
      expect(() => new ApiConfig({ ...production, ...smtp, SECURITY_MAIL_TO: address }))
        .toThrow('SECURITY_MAIL_TO');
    });
  });

  it('035/FR-009 refuses a queue outside this host, because that leg has no TLS', () => {
    const base = {
      ...auth,
      DATABASE_URL: 'postgres://x',
      MAIL_FROM: 'no-reply@x-nurse.app',
      SECURITY_MAIL_TO: 'security@x-nurse.app',
    };
    ['smtp.example.test', '10.0.0.4', '127.0.0.1.example.test', '0.0.0.0'].forEach((host) => {
      expect(() => new ApiConfig({ ...base, SMTP_HOST: host })).toThrow('SMTP_HOST');
    });
    ['127.0.0.1', '::1', 'localhost'].forEach((host) => {
      expect(new ApiConfig({ ...base, SMTP_HOST: host }).mail).toMatchObject({ mode: 'smtp', host });
    });
  });

  it('035/FR-003 sends the signed refresh to the internal address of the site', () => {
    const base = { ...auth, DATABASE_URL: 'postgres://x', SITE_URL: 'https://site.test' };
    expect(new ApiConfig(base).siteInternalOrigins).toEqual(['https://site.test']);
    expect(new ApiConfig({ ...base, SITE_INTERNAL_URL: ' ' }).siteInternalOrigins).toEqual(['https://site.test']);
    const config = new ApiConfig({ ...base, SITE_INTERNAL_URL: 'http://127.0.0.1:3100/x' });
    expect(config).toMatchObject({
      siteOrigin: 'https://site.test', siteInternalOrigins: ['http://127.0.0.1:3100'],
    });
    expect(config.allowedOrigins).not.toContain('http://127.0.0.1:3100');
    expect(new ApiConfig({
      ...base,
      SITE_INTERNAL_URL: ' http://127.0.0.1:3100 , http://127.0.0.1:3101/x,http://127.0.0.1:3100/',
    }).siteInternalOrigins).toEqual(['http://127.0.0.1:3100', 'http://127.0.0.1:3101']);
    ['nope', 'file:///tmp/x', 'localhost:3100', 'http://127.0.0.1:3100,', ',',
      'http://127.0.0.1:3100,nope'].forEach((url) => {
      expect(() => new ApiConfig({ ...base, SITE_INTERNAL_URL: url })).toThrow('SITE_INTERNAL_URL');
    });
  });

  it('has no mode without mail delivery: a former preview must name its mail queue (T-034)', () => {
    const preview = { ...auth, DATABASE_URL: 'postgres://x', APP_ENV: 'preview' };
    expect(() => new ApiConfig({ ...preview, NODE_ENV: 'production', MAILPIT_URL: '' }))
      .toThrow('SMTP_HOST');
    expect(() => new ApiConfig({ ...preview, MAILPIT_URL: '' })).toThrow('MAILPIT_URL');
  });

  it('turns the meal readers on by key, and refuses half of a pair (021/FR-015, FR-017)', () => {
    const read = (extra: Record<string, string>) => {
      const config = new ApiConfig({ ...auth, DATABASE_URL: 'postgres://x', ...extra });
      return [config.mealReader, config.freeMealReader];
    };
    expect(read({})).toEqual([null, null]);
    expect(read({ MEAL_READER_KEY: ' key ' }))
      .toEqual([{ endpoint: 'https://api.anthropic.com/', key: 'key' }, null]);
    expect(read({ MEAL_READER_FREE_URL: 'http://free.test/chat', MEAL_READER_FREE_KEY: 'free' }))
      .toEqual([null, { endpoint: 'http://free.test/chat', key: 'free' }]);
    expect(() => read({ MEAL_READER_URL: 'http://x.test' })).toThrow('MEAL_READER_KEY');
    expect(() => read({ MEAL_READER_FREE_KEY: 'free' })).toThrow('MEAL_READER_FREE_URL');
  });

  it('reads the Google client id from GOOGLE_CLIENT_ID or the host name', () => {
    expect(new ApiConfig({ ...auth, DATABASE_URL: 'postgres://x' }).google).toBeNull();
    expect(new ApiConfig({
      ...auth,
      DATABASE_URL: 'postgres://x',
      X_COACH_GOOGLE_CLIENT_ID: ' host-client ',
      X_COACH_GOOGLE_CLIENT_SECRET: ' host-secret ',
    }).google).toEqual({
      clientId: 'host-client',
      clientSecret: 'host-secret',
      tokenInfoUrl: 'https://oauth2.googleapis.com/tokeninfo',
    });
    expect(() => new ApiConfig({
      ...auth,
      DATABASE_URL: 'postgres://x',
      GOOGLE_CLIENT_ID: 'client',
      GOOGLE_TOKENINFO_URL: 'not-a-url',
    })).toThrow('GOOGLE_TOKENINFO_URL');
    expect(new ApiConfig({
      ...auth,
      DATABASE_URL: 'postgres://x',
      GOOGLE_CLIENT_ID: 'client',
      GOOGLE_TOKENINFO_URL: 'http://google.test/tokeninfo',
    }).google?.tokenInfoUrl).toBe('http://google.test/tokeninfo');
    expect(() => new ApiConfig({
      ...auth,
      DATABASE_URL: 'postgres://x',
      APP_ENV: 'production',
      SMTP_HOST: '127.0.0.1',
      MAIL_FROM: 'no-reply@x-nurse.app',
      SECURITY_MAIL_TO: 'security@x-nurse.app',
      GOOGLE_CLIENT_ID: 'client',
      GOOGLE_TOKENINFO_URL: 'http://127.0.0.1:3215/tokeninfo',
    })).toThrow('GOOGLE_TOKENINFO_URL');
  });
});

it('001/FR-047 requires complete VAPID credentials and a contact address', () => {
  const common = { ...auth, DATABASE_URL: 'postgres://x' };
  const keys = { PUSH_VAPID_PUBLIC_KEY: ' public ', PUSH_VAPID_PRIVATE_KEY: ' private ' };
  expect(new ApiConfig(common).pushVapid).toBeNull();
  expect(() => new ApiConfig({ ...common, ...keys })).toThrow('PUSH_VAPID_SUBJECT');
  expect(() => new ApiConfig({ ...common, ...keys, PUSH_VAPID_SUBJECT: 'http://example.test' }))
    .toThrow('PUSH_VAPID_SUBJECT');
  expect(new ApiConfig({ ...common, ...keys, PUSH_VAPID_SUBJECT: ' mailto:ops@example.test ' }).pushVapid)
    .toEqual({ publicKey: 'public', privateKey: 'private', subject: 'mailto:ops@example.test' });
});

it('002/T-114 rejects unsupported characters in health key identifiers', () => {
  expect(() => new ApiConfig({
    ...auth, DATABASE_URL: 'postgres://x', HEALTH_FIELD_KEYS: auth.HEALTH_FIELD_KEYS.replace('k1:', 'bad.id:'),
  })).toThrow('HEALTH_FIELD_KEYS ids are alphanumeric');
});

it('039/FR-006 keeps the read cache on this host, and off without an address', () => {
  const read = (more: Record<string, string>) => new ApiConfig({
    ...auth, DATABASE_URL: 'postgres://x', ...more,
  }).readCache;
  expect(read({})).toBeNull();
  expect(read({ REDIS_URL: ' redis+unix:///run/redis/redis-server.sock ' })).toEqual({
    url: 'redis+unix:///run/redis/redis-server.sock', seconds: 300, namespace: 'local',
  });
  expect(read({ REDIS_URL: 'redis://127.0.0.1:6379', READ_CACHE_SECONDS: '60', RELEASE_ID: 'abc' }))
    .toEqual({ url: 'redis://127.0.0.1:6379', seconds: 60, namespace: 'abc' });
  ['redis://cache.example.test:6379', 'rediss://127.0.0.1', 'not an address'].forEach((url) => {
    expect(() => read({ REDIS_URL: url })).toThrow('REDIS_URL must be a Redis of this host');
  });
  ['0', '1.5', '86401', 'soon'].forEach((seconds) => {
    expect(() => read({ REDIS_URL: 'redis://localhost', READ_CACHE_SECONDS: seconds }))
      .toThrow('READ_CACHE_SECONDS');
  });
});
