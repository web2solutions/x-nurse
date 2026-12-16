import { ruleErrorMessage, type Locale, type RuleCode } from '@x-nurse/i18n';
import { RoleMatrix, type OperatorAction, type OperatorRole } from './role-gate';
import type { RuleResult } from './rules';

export type AuditRow = {
  operatorId: string;
  roles: OperatorRole[];
  action: OperatorAction;
  target: string;
  before: null;
  after: null;
  at: Date;
  from: string;
  result: 'rejected' | 'allowed';
  /** Why the action was taken (decision 0019 item 5); null for actions that need none. */
  justification: string | null;
};

export type OperatorGateInput = {
  operatorId: string;
  roles: OperatorRole[];
  active: boolean;
  action: OperatorAction;
  target: string;
  from: string;
  at: Date;
  locale: Locale;
  /** Required for a health-data reveal, a deletion, and a manual exchange rate (0019 item 5). */
  justification?: string | null;
};

export type SaveAudit = (row: AuditRow) => Promise<void>;

/** Checks an operator action against the role matrix and audits every attempt. */
export default class OperatorGate {
  readonly #matrix: RoleMatrix;

  readonly #saveAudit: SaveAudit;

  constructor(saveAudit: SaveAudit, matrix: RoleMatrix = new RoleMatrix()) {
    this.#saveAudit = saveAudit;
    this.#matrix = matrix;
  }

  async authorize(input: OperatorGateInput): Promise<RuleResult<{ action: OperatorGateInput['action'] }>> {
    if (!input.active) {
      await this.#saveAudit(OperatorGate.#row(input, 'rejected'));
      return OperatorGate.#reject(input, 'operator_inactive', []);
    }
    if (!this.#matrix.allows(input.roles, input.action)) {
      await this.#saveAudit(OperatorGate.#row(input, 'rejected'));
      return OperatorGate.#reject(input, 'role_denied', ['action']);
    }
    await this.#saveAudit(OperatorGate.#row(input, 'allowed'));
    return { status: 'accepted', value: { action: input.action } };
  }

  static #row(input: OperatorGateInput, result: AuditRow['result']): AuditRow {
    return {
      operatorId: input.operatorId,
      roles: input.roles,
      action: input.action,
      target: input.target,
      before: null,
      after: null,
      at: input.at,
      from: input.from,
      result,
      justification: input.justification ?? null,
    };
  }

  static #reject(input: OperatorGateInput, code: RuleCode, fields: string[]): RuleResult<never> {
    return {
      status: 'rejected',
      error: { code, message: ruleErrorMessage(input.locale, code), fields },
    };
  }
}
