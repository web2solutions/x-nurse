import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';
import type { LaunchRecord, LaunchStore } from './training-ports';

/** Re-checks the operator's current password (002/FR-029). */
export interface OperatorVerifier {
  verify(operatorId: string, password: string): Promise<boolean>;
}

export type LaunchAuditRow = {
  operatorId: string;
  action: string;
  at: Date;
};

/**
 * The product launch switch (007/FR-009): one row, default off, super admin only. Every change
 * requires the current password again and writes an audit record naming who changed it and
 * when.
 */
export default class LaunchSwitch {
  readonly #launch: LaunchStore;

  readonly #verifier: OperatorVerifier;

  readonly #clock: Clock;

  readonly #audit: (row: LaunchAuditRow) => Promise<void>;

  constructor(
    launch: LaunchStore,
    verifier: OperatorVerifier,
    clock: Clock,
    audit: (row: LaunchAuditRow) => Promise<void>,
  ) {
    this.#launch = launch;
    this.#verifier = verifier;
    this.#clock = clock;
    this.#audit = audit;
  }

  async read(): Promise<{ launched: boolean }> {
    const record = await this.#launch.read();
    return { launched: record?.launched ?? false };
  }

  async change(
    operator: OperatorContext,
    password: string,
    launched: boolean,
  ): Promise<
    { status: 'ok'; value: { launched: boolean } }
    | { status: 'denied' }
    | { status: 'confirmation_failed' }
    > {
    if (!operator.roles.includes('super admin')) {
      return { status: 'denied' };
    }
    if (!await this.#verifier.verify(operator.operatorId, password)) {
      return { status: 'confirmation_failed' };
    }
    const record: LaunchRecord = { launched, changedAt: this.#clock.now() };
    await this.#launch.write(record);
    await this.#audit({ operatorId: operator.operatorId, action: 'launch:write', at: record.changedAt });
    return { status: 'ok', value: { launched } };
  }
}
