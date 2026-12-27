import { expect, test } from 'bun:test';
import LocalCatalog from './export.ts';

test('034/T-002 AC-002.3 only a local isolated database is accepted', () => {
  ['postgres://example.org/db', 'postgres://localhost/db?host=remote',
    'postgres://localhost@production.example/db', 'https://localhost/db', 'postgres://127.0.0.1/'].forEach((input) => {
    expect(() => LocalCatalog.check(input)).toThrow();
  });
  expect(LocalCatalog.check('postgres://127.0.0.1/local').pathname).toBe('/local');
});

test('034/T-006 AC-018.1 promoted files match the hosted artifact', async () => {
  await expect(LocalCatalog.verifyPromotion()).resolves.toBeUndefined();
  await expect(LocalCatalog.verifyPromotion({})).rejects.toThrow();
});

test('034/T-002 FR-002 refuses a missing envelope key before connecting', async () => {
  await expect(LocalCatalog.run('postgres://localhost/local', '.', Buffer.alloc(0)))
    .rejects.toThrow('Missing sealed demo key or target');
});
