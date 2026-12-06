import { describe, expect, it } from 'vitest';
import ApiConfig from './api-config';

describe('api config', () => {
  it('reads the database, host, port, and origin allowlist', () => {
    const config = new ApiConfig({
      DATABASE_URL: ' postgres://local ',
      API_HOST: '0.0.0.0',
      API_PORT: '9000',
      ALLOWED_ORIGINS: 'http://a.test, http://b.test,',
    });
    expect(config).toMatchObject({
      databaseUrl: 'postgres://local',
      host: '0.0.0.0',
      port: 9000,
      allowedOrigins: ['http://a.test', 'http://b.test'],
    });
    expect(new ApiConfig({ DATABASE_URL: 'postgres://x' })).toMatchObject({
      host: '127.0.0.1',
      port: 8788,
      allowedOrigins: [],
    });
  });

  it('refuses a missing database, a bad port, and a wildcard origin', () => {
    expect(() => new ApiConfig({})).toThrow('DATABASE_URL is required');
    expect(() => new ApiConfig({ DATABASE_URL: 'x', API_PORT: 'abc' })).toThrow('API_PORT');
    expect(() => new ApiConfig({ DATABASE_URL: 'x', ALLOWED_ORIGINS: '*' })).toThrow('wildcard');
  });
});
