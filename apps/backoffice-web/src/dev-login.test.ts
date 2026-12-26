import { expect, test } from 'bun:test';
import { devLogin } from './dev-login';

test('006/AC-023.3 production sign-in stays empty even with the preview flag', () => {
  const { PROD, VITE_PREVIEW_LOGIN } = process.env;
  try {
    process.env.PROD = '1';
    process.env.VITE_PREVIEW_LOGIN = '1';
    expect(devLogin('operator')).toBeNull();
  } finally {
    if (PROD === undefined) delete process.env.PROD;
    else process.env.PROD = PROD;
    if (VITE_PREVIEW_LOGIN === undefined) delete process.env.VITE_PREVIEW_LOGIN;
    else process.env.VITE_PREVIEW_LOGIN = VITE_PREVIEW_LOGIN;
  }
});
