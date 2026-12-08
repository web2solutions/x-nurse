import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';
import type { BackofficeReadStore, DashboardNumbers } from './backoffice-reads';

/** Days in each dashboard series. */
export const dashboardSeriesDays = 14;

export type DashboardResult = { status: 'denied' } | { status: 'ok'; value: DashboardNumbers };

/**
 * The aggregate home dashboard (003/FR-021, AC-021.1): every operator role reads it and no
 * name, e-mail, or health datum appears. The role gate audits the attempt like any other
 * gated read.
 */
export default class DashboardSummary {
  readonly #store: BackofficeReadStore;

  readonly #clock: Clock;

  readonly #gate: OperatorGate;

  constructor(
    store: BackofficeReadStore,
    saveAudit: (row: AuditRow) => Promise<void>,
    clock: Clock,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#gate = new OperatorGate(saveAudit);
  }

  async summarize(operator: OperatorContext): Promise<DashboardResult> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'dashboard:read',
      target: 'dashboard',
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    if (result.status !== 'accepted') {
      return { status: 'denied' };
    }
    return { status: 'ok', value: await this.#store.dashboard() };
  }
}
