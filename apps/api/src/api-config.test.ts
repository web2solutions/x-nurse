import { describe, expect, it } from 'vitest';
import { AccessTokenSecret, ApiDatabaseUrl, WebOrigin } from './api-config';

describe('api configuration', () => {
  it('requires the customer role and an explicit origin', () => {
    expect(new ApiDatabaseUrl(
      'postgres://app_customer:local-secret@127.0.0.1:54331/x_nurse',
    ).href).toContain('app_customer');
    expect(() => new ApiDatabaseUrl(undefined)).toThrow('DATABASE_URL is required');
    expect(() => new ApiDatabaseUrl('postgres://postgres:secret@127.0.0.1/x_nurse')).toThrow(
      'DATABASE_URL must use the app_customer role',
    );
    expect(() => new ApiDatabaseUrl('not a url')).toThrow('DATABASE_URL is invalid');
    expect(new AccessTokenSecret('a'.repeat(32)).value).toHaveLength(32);
    expect(() => new AccessTokenSecret('short')).toThrow('ACCESS_TOKEN_SECRET is required');
    expect(new WebOrigin(undefined).value).toBe('http://127.0.0.1:5176');
    expect(() => new WebOrigin('*')).toThrow('WEB_ORIGIN must be an explicit origin');
  });
});
