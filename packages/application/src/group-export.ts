import type { Clock, IdSource, TokenCodec } from './ports';

export type GroupExportFile = {
  id: string;
  kind: string;
  contentType: string;
  bytesBase64: string;
};

export type GroupExportPayload = {
  groupId: string;
  exportedAt: string;
  members: { id: string; name: string; role: string }[];
  files: GroupExportFile[];
};

export type GroupExportRecord = {
  id: string;
  groupId: string;
  accountId: string;
  tokenHash: string;
  payload: GroupExportPayload;
  expiresAt: Date;
  usedAt: Date | null;
};

export interface GroupExportStore {
  save(record: GroupExportRecord): Promise<void>;
  consume(tokenHash: string, now: Date): Promise<GroupExportRecord | null>;
  members(groupId: string): Promise<{ id: string; name: string; role: string }[]>;
  files(groupId: string): Promise<GroupExportFile[]>;
  audit(accountId: string, groupId: string, exportId: string, at: Date): Promise<void>;
}

const exportMs = 10 * 60 * 1000;

/**
 * Group data export of 002/FR-031: JSON plus stored files, a short-lived single-use link,
 * and an audit row. Re-authentication happens before this use case is called.
 */
export default class GroupExport {
  readonly #store: GroupExportStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #tokens: TokenCodec;

  constructor(store: GroupExportStore, clock: Clock, ids: IdSource, tokens: TokenCodec) {
    this.#store = store;
    this.#clock = clock;
    this.#ids = ids;
    this.#tokens = tokens;
  }

  async request(accountId: string, groupId: string): Promise<{ token: string; expiresAt: Date }> {
    const now = this.#clock.now();
    const token = this.#tokens.newToken();
    const id = this.#ids.next();
    const payload: GroupExportPayload = {
      groupId,
      exportedAt: now.toISOString(),
      members: await this.#store.members(groupId),
      files: await this.#store.files(groupId),
    };
    const expiresAt = new Date(now.getTime() + exportMs);
    await this.#store.save({
      id,
      groupId,
      accountId,
      tokenHash: this.#tokens.hash(token),
      payload,
      expiresAt,
      usedAt: null,
    });
    await this.#store.audit(accountId, groupId, id, now);
    return { token, expiresAt };
  }

  async download(token: string): Promise<GroupExportPayload | null> {
    if (token.length === 0 || token.length > 256) {
      return null;
    }
    const record = await this.#store.consume(this.#tokens.hash(token), this.#clock.now());
    return record?.payload ?? null;
  }
}
