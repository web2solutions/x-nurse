import { createHash } from 'node:crypto';
import type { StoredSuggestion, SuggestionBody } from '@x-nurse/application';
import type HealthFieldVault from './health-field-vault';

type Row = Record<string, unknown>;

/** Seals and opens the health content of a prescription suggestion (025/NFR-004). */
export default class SuggestionBodyCodec {
  /** The columns `view` reads. */
  static readonly columns = 'id, author_kind, author_name, author_detail, state, body, body_sealed, accepted_parts';

  readonly #vault: HealthFieldVault;

  constructor(vault: HealthFieldVault) {
    this.#vault = vault;
  }

  seal(body: unknown): string {
    return this.#vault.seal(JSON.stringify(body));
  }

  /** Only an API older than decision 0040 writes `body`, so a readable body is the newer one. */
  open(row: Row): SuggestionBody {
    const raw = (
      row.body ?? JSON.parse(this.#vault.open(String(row.body_sealed)))
    ) as SuggestionBody;
    return {
      ...raw,
      substance: raw.substance ?? null,
      protocolId: raw.protocolId ?? null,
      weekday: raw.weekday ?? null,
    };
  }

  /** The same values give the same version, whatever the order of the stored keys. */
  static #version(body: SuggestionBody): string {
    const fields = Object.entries(body).sort(([a], [b]) => (a < b ? -1 : 1));
    return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
  }

  view(row: Row): StoredSuggestion {
    const body = this.open(row);
    const parts = String(row.accepted_parts ?? '').replace(/[{}]/gu, '').split(',');
    return {
      id: String(row.id),
      authorKind: row.author_kind as StoredSuggestion['authorKind'],
      authorName: String(row.author_name),
      authorDetail: String(row.author_detail ?? ''),
      state: row.state as StoredSuggestion['state'],
      acceptedParts: parts.filter((part): part is StoredSuggestion['acceptedParts'][number] => (
        part === 'nutrition' || part === 'training' || part === 'dose'
      )),
      version: SuggestionBodyCodec.#version(body),
      body,
    };
  }
}
