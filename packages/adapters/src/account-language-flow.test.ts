import { AccountLanguage } from '@x-nurse/application';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAccountLanguageStore from './postgres-account-language-store';
import PostgresAuthStore from './postgres-auth-store';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

describe('account language on Postgres (032/FR-002, NFR-003)', () => {
  let database: Sequelize;
  let language: AccountLanguage;
  let store: PostgresAuthStore;
  const ids = new UuidSource();

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    store = new PostgresAuthStore(database);
    language = new AccountLanguage(new PostgresAccountLanguageStore(database));
  });

  afterEach(async () => {
    await database.close();
  });

  const openAccount = async () => {
    const id = ids.next();
    const groupId = ids.next();
    const memberId = ids.next();
    const tokens = new RandomTokens();
    await store.createAccount({
      id, groupId, memberId, email: `${id}@example.com`, timeZone: 'UTC', passwordHash: 'hash',
    }, {
      hash: tokens.hash(tokens.newToken()), kind: 'confirmation', expiresAt: new Date('2026-12-26T00:00:00Z'),
    });
    return id;
  };

  it('opens a new account in Portuguese and stores English', async () => {
    const id = await openAccount();
    await expect(language.read(id)).resolves.toEqual({ status: 'ok', language: 'pt' });
    await expect(language.write(id, 'en')).resolves.toEqual({ status: 'ok', language: 'en' });
    await expect(language.read(id)).resolves.toEqual({ status: 'ok', language: 'en' });
  });

  it('reads an unknown stored value as Portuguese', async () => {
    const id = await openAccount();
    await database.query('ALTER TABLE accounts DROP CONSTRAINT accounts_language_locale');
    await database.query('UPDATE accounts SET language = :language WHERE id = :id', {
      replacements: { language: 'es', id },
    });
    await expect(language.read(id)).resolves.toEqual({ status: 'ok', language: 'pt' });
  });

  it('refuses a language the spec does not offer', async () => {
    const id = await openAccount();
    await expect(language.write(id, 'es')).resolves.toEqual({ status: 'invalid' });
    await expect(language.read(id)).resolves.toEqual({ status: 'ok', language: 'pt' });
  });
});
