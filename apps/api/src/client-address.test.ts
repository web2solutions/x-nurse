import { describe, expect, it } from 'bun:test';
import ApiConfig from './api-config';
import ClientAddress from './client-address';

const socket = '10.0.0.1';

describe('ClientAddress (002/AC-021.2)', () => {
  it('ignores every header when the host declares none', () => {
    expect(new ClientAddress(null).of({ 'x-forwarded-for': '203.0.113.9' }, socket)).toBe('10.0.0.1');
  });

  it('uses only the declared header, and only one valid address', () => {
    const address = new ClientAddress('x-client');
    expect(address.of({ 'x-client': ' 203.0.113.9 ' }, socket)).toBe('203.0.113.9');
    expect(address.of({ 'x-client': '2001:db8::1' }, socket)).toBe('2001:db8::1');
    ['', 'unknown', '203.0.113.9, 198.51.100.1', '203.0.113.9:80'].forEach((value) => {
      expect(address.of({ 'x-client': value }, socket)).toBe('10.0.0.1');
    });
    expect(address.of({ 'x-forwarded-for': '203.0.113.9' }, socket)).toBe('10.0.0.1');
  });

  it('has no address when the socket has none and the header is not valid', () => {
    expect(new ClientAddress('x-client').of({ 'x-client': 'unknown' }, undefined)).toBeUndefined();
  });

  it('refuses a setting that is not one header name', () => {
    expect(() => new ApiConfig({
      DATABASE_URL: 'postgres://unused',
      ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
      APP_ORIGIN: 'http://127.0.0.1:5176',
      MAILPIT_URL: 'http://mail.test',
      OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
      HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
      JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
      SITE_URL: 'http://127.0.0.1:3100',
      SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
      CLIENT_ADDRESS_HEADER: 'x-one, x-two',
    })).toThrow('CLIENT_ADDRESS_HEADER');
  });
});
