import { describe, expect, it } from 'bun:test';
import AccountLanguage, { type AccountLanguageStore, type AccountLocale } from './account-language';

class MemoryLanguageStore implements AccountLanguageStore {
  readonly rows = new Map<string, string>();

  async readLanguage(accountId: string): Promise<string | null> {
    return this.rows.has(accountId) ? this.rows.get(accountId) ?? null : null;
  }

  async writeLanguage(accountId: string, language: AccountLocale): Promise<boolean> {
    if (!this.rows.has(accountId)) {
      return false;
    }
    this.rows.set(accountId, language);
    return true;
  }
}

describe('AccountLanguage (032/FR-002)', () => {
  it('treats an unknown stored value as Portuguese', async () => {
    const store = new MemoryLanguageStore();
    store.rows.set('a', 'de');
    const language = new AccountLanguage(store);
    await expect(language.read('a')).resolves.toEqual({ status: 'ok', language: 'pt' });
  });

  it('writes only English or Portuguese', async () => {
    const store = new MemoryLanguageStore();
    store.rows.set('a', 'pt');
    const language = new AccountLanguage(store);
    await expect(language.write('a', 'en')).resolves.toEqual({ status: 'ok', language: 'en' });
    await expect(language.write('a', 'fr')).resolves.toEqual({ status: 'invalid' });
  });
});
