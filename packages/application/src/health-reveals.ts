import {
  OperatorGate, type AuditRow, type OperatorAction, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

/** The kinds of decision 0019 item 10; lab results and measurements have no store yet. */
export const revealKinds = ['dose_note', 'health_profile', 'lab_result', 'measurement'] as const;

export type RevealKind = (typeof revealKinds)[number];

export const revealMinutesRange = { min: 5, max: 60 } as const;

export const justificationRange = { min: 10, max: 500 } as const;

/** One sealed item of a member, listed without its content. */
export type SealedItem = {
  memberId: string;
  memberName: string;
  kind: RevealKind;
  itemId: string;
  onDay: string;
};

export type OpenReveal = { id: string; kind: RevealKind; itemId: string; expiresAt: Date };

export type NewReveal = {
  id: string;
  operatorId: string;
  memberId: string;
  kind: RevealKind;
  itemId: string;
  justification: string;
  revealedAt: Date;
  expiresAt: Date;
};

/** Postgres side of the reveal; the store never sees the key ring or the opened content. */
export interface RevealStore {
  groupOfAccount(accountId: string): Promise<string | null>;
  sealedItems(groupId: string): Promise<SealedItem[]>;
  openReveals(operatorId: string, at: Date): Promise<OpenReveal[]>;
  revealMinutes(): Promise<number>;
  setRevealMinutes(minutes: number, operatorId: string, at: Date): Promise<void>;
  save(reveal: NewReveal): Promise<void>;
  /** The ciphertext, only while the reveal of this operator is open at `at`; else null. */
  sealedValue(revealId: string, operatorId: string, at: Date): Promise<
  { kind: RevealKind; sealed: string } | null
  >;
}

export type RevealPorts = {
  store: RevealStore;
  vault: { open(stored: string): string };
  ids: { next(): string };
  clock: { now(): Date };
  saveAudit: (row: AuditRow) => Promise<void>;
};

/** One revealed field: the name the screen labels and its value, never stored or logged. */
export type RevealedField = { field: string; value: string };

export type RevealsListing = {
  revealMinutes: number;
  items: (SealedItem & { reveal: { id: string; expiresAt: Date } | null })[];
};

export type RevealResult =
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

/**
 * Health-data reveal (003/FR-012, AC-012.1; decision 0019 item 10). The account's sealed items
 * are listed masked. Support or a super admin opens one with a justification for the configured
 * time; every list, open, and read passes the role gate and is audited, the audit target naming
 * the reveal so the justification stays with the read. The content is opened in memory for the
 * answer and never written to the reveal, the audit, or a log.
 */
export default class HealthReveals {
  readonly #ports: RevealPorts;

  readonly #gate: OperatorGate;

  constructor(ports: RevealPorts) {
    this.#ports = ports;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  /** The account's sealed items, masked, with the operator's reveals still open. */
  async list(
    operator: OperatorContext,
    accountId: string,
  ): Promise<{ status: 'ok'; listing: RevealsListing } | RevealResult> {
    if (!await this.#allowed(operator, 'health:reveal', `account:${accountId}`)) {
      return { status: 'denied' };
    }
    const groupId = await this.#ports.store.groupOfAccount(accountId);
    if (groupId === null) {
      return { status: 'not_found' };
    }
    const now = this.#ports.clock.now();
    const [items, open, revealMinutes] = await Promise.all([
      this.#ports.store.sealedItems(groupId),
      this.#ports.store.openReveals(operator.operatorId, now),
      this.#ports.store.revealMinutes(),
    ]);
    return {
      status: 'ok',
      listing: {
        revealMinutes,
        items: items.map((item) => {
          const reveal = open.find(
            (entry) => entry.kind === item.kind && entry.itemId === item.itemId,
          );
          const window = reveal ? { id: reveal.id, expiresAt: reveal.expiresAt } : null;
          return { ...item, reveal: window };
        }),
      },
    };
  }

  /** Opens one item for the configured minutes after a justification. */
  async reveal(
    operator: OperatorContext,
    input: { accountId: string; kind: string; itemId: string; justification: string },
  ): Promise<{ status: 'revealed'; id: string; expiresAt: Date } | RevealResult> {
    if (!await this.#allowed(operator, 'health:reveal', `account:${input.accountId}`)) {
      return { status: 'denied' };
    }
    const justification = input.justification.trim();
    if (justification.length < justificationRange.min
      || justification.length > justificationRange.max) {
      return { status: 'invalid', fields: ['justification'] };
    }
    const groupId = await this.#ports.store.groupOfAccount(input.accountId);
    const items = groupId === null ? [] : await this.#ports.store.sealedItems(groupId);
    const item = items.find((entry) => entry.kind === input.kind && entry.itemId === input.itemId);
    if (!item) {
      return { status: 'not_found' };
    }
    const now = this.#ports.clock.now();
    const minutes = await this.#ports.store.revealMinutes();
    const reveal: NewReveal = {
      id: this.#ports.ids.next(),
      operatorId: operator.operatorId,
      memberId: item.memberId,
      kind: item.kind,
      itemId: item.itemId,
      justification,
      revealedAt: now,
      expiresAt: new Date(now.getTime() + minutes * 60_000),
    };
    await this.#ports.store.save(reveal);
    await this.#allowed(
      operator,
      'health:reveal',
      `reveal:${reveal.id}:opened`,
      justification,
    );
    return { status: 'revealed', id: reveal.id, expiresAt: reveal.expiresAt };
  }

  /** Reads an open reveal; an expired or foreign one is masked again (AC-012.1). */
  async read(
    operator: OperatorContext,
    revealId: string,
  ): Promise<{ status: 'ok'; fields: RevealedField[] } | { status: 'expired' } | RevealResult> {
    if (!await this.#allowed(operator, 'health:reveal', `reveal:${revealId}`)) {
      return { status: 'denied' };
    }
    const found = await this.#ports.store.sealedValue(
      revealId,
      operator.operatorId,
      this.#ports.clock.now(),
    );
    if (found === null) {
      return { status: 'expired' };
    }
    const opened = this.#ports.vault.open(found.sealed);
    if (found.kind === 'dose_note') {
      return { status: 'ok', fields: [{ field: 'note', value: opened }] };
    }
    const record = JSON.parse(opened) as Record<string, unknown>;
    return {
      status: 'ok',
      fields: Object.entries(record)
        .filter((entry) => entry[1] !== null && entry[1] !== '')
        .map(([field, value]) => ({ field, value: String(value) })),
    };
  }

  /** The reveal duration, a platform setting only a super admin changes (5 to 60 minutes). */
  async setRevealMinutes(
    operator: OperatorContext,
    minutes: number,
  ): Promise<{ status: 'saved'; minutes: number } | RevealResult> {
    if (!await this.#allowed(operator, 'operations:write', `setting:reveal_minutes:${minutes}`)) {
      return { status: 'denied' };
    }
    if (!Number.isInteger(minutes)
      || minutes < revealMinutesRange.min || minutes > revealMinutesRange.max) {
      return { status: 'invalid', fields: ['minutes'] };
    }
    await this.#ports.store.setRevealMinutes(minutes, operator.operatorId, this.#ports.clock.now());
    return { status: 'saved', minutes };
  }

  async #allowed(
    operator: OperatorContext,
    action: OperatorAction,
    target: string,
    justification: string | null = null,
  ) {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action,
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
      justification,
    });
    return result.status === 'accepted';
  }
}
