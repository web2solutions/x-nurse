import { expect, test } from 'bun:test';
import LocalCatalog from './export.ts';

test('034/T-002 AC-002.3 only a local isolated database is accepted', () => {
  ['postgres://example.org/db', 'postgres://localhost/db?host=remote',
    'postgres://localhost@production.example/db', 'https://localhost/db', 'postgres://127.0.0.1/'].forEach((input) => {
    expect(() => LocalCatalog.check(input)).toThrow();
  });
  expect(LocalCatalog.check('postgres://127.0.0.1/local').pathname).toBe('/local');
});

test('034/T-006 AC-024.1 data without a release enters development, and never the hosted database', async () => {
  const names = await LocalCatalog.unpromoted({});
  expect(names).toContain('tools/seed/data/diet-recipes.json');
  expect(names).toContain('seed/lake-derivations.json');
  expect(await LocalCatalog.unpromoted({ 'seed/gone.json': 'x' })).toContain('seed/gone.json');
  await expect(LocalCatalog.verifyPromotion(false, {})).resolves.toBeUndefined();
  await expect(LocalCatalog.verifyPromotion(true, {})).rejects.toThrow('Seed differs');
});

test('034/T-002 FR-002 refuses a missing envelope key before connecting', async () => {
  await expect(LocalCatalog.run('postgres://localhost/local', '.', Buffer.alloc(0)))
    .rejects.toThrow('Missing sealed demo key or target');
});

test('034/T-009 FR-012 refuses a private export outside the managed root before connecting', async () => {
  await expect(LocalCatalog.run(
    'postgres://localhost/local',
    '.',
    Buffer.alloc(32),
    Buffer.alloc(32),
  )).rejects.toThrow('Private export requires LAKE_CUSTOMER_ROOT and its exports directory');
  await expect(LocalCatalog.run(
    'postgres://localhost/local',
    '.',
    Buffer.alloc(32),
    Buffer.alloc(31),
  )).rejects.toThrow('Missing sealed customer key');
});
