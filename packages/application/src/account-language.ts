/** The two languages the customer area offers (032/FR-001). */
export const accountLocales = ['en', 'pt'] as const;

export type AccountLocale = (typeof accountLocales)[number];

/** Reads and writes the signed-in account language (032/FR-002, NFR-003). */
export interface AccountLanguageStore {
  readLanguage(accountId: string): Promise<string | null>;
  writeLanguage(accountId: string, language: AccountLocale): Promise<boolean>;
}

export type AccountLanguageResult =
  | { status: 'ok'; language: AccountLocale }
  | { status: 'missing' }
  | { status: 'invalid' };

/**
 * The customer area language of one account. Unknown stored values read as Portuguese
 * (032/§10). The preference is not health data.
 */
export default class AccountLanguage {
  readonly #store: AccountLanguageStore;

  constructor(store: AccountLanguageStore) {
    this.#store = store;
  }

  async read(accountId: string): Promise<AccountLanguageResult> {
    const stored = await this.#store.readLanguage(accountId);
    if (stored === null) {
      return { status: 'missing' };
    }
    return { status: 'ok', language: AccountLanguage.parse(stored) };
  }

  async write(accountId: string, value: unknown): Promise<AccountLanguageResult> {
    if (!AccountLanguage.isLocale(value)) {
      return { status: 'invalid' };
    }
    const saved = await this.#store.writeLanguage(accountId, value);
    return saved ? { status: 'ok', language: value } : { status: 'missing' };
  }

  /** Unknown or empty values are Portuguese, the customer-area default. */
  static parse(value: unknown): AccountLocale {
    return AccountLanguage.isLocale(value) ? value : 'pt';
  }

  static isLocale(value: unknown): value is AccountLocale {
    return typeof value === 'string' && (accountLocales as readonly string[]).includes(value);
  }
}
