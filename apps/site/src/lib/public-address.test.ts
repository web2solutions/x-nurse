import {
  afterEach, describe, expect, it,
} from 'bun:test';
import PublicAddress from './public-address';

describe('public address (035/FR-001, FR-010)', () => {
  const mode = process.env.NODE_ENV;
  const setMode = (value: string | undefined) => {
    Object.assign(process.env, { NODE_ENV: value });
  };

  afterEach(() => setMode(mode));

  it('uses the configured address and drops the final slash', () => {
    expect(PublicAddress.required('X', ' https://x-coach.app/app/ ', 'http://127.0.0.1:1'))
      .toBe('https://x-coach.app/app');
  });

  it('stops a production build without an address', () => {
    setMode('production');
    [undefined, '', '  '].forEach((value) => {
      expect(() => PublicAddress.required('NEXT_PUBLIC_API_URL', value, 'http://127.0.0.1:1'))
        .toThrow('NEXT_PUBLIC_API_URL is required');
    });
  });

  it('falls back to the local address outside production', () => {
    setMode('development');
    expect(PublicAddress.required('X', undefined, 'http://127.0.0.1:1')).toBe('http://127.0.0.1:1');
  });

  it('refuses a value that is not an HTTP address', () => {
    ['x-coach.app', 'ftp://x-coach.app', 'http://'].forEach((value) => {
      expect(() => PublicAddress.required('X', value, 'http://127.0.0.1:1')).toThrow('HTTP address');
    });
  });
});
