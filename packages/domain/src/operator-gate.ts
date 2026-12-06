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
};

export type OperatorGateInput = {
  operatorId: string;
  roles: OperatorRole[];
  active: boolean;
  action: OperatorAction;
  target: string;
  from: string;
  at: Date;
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
      return { status: 'rejected', error: { code: 'operator_inactive', fields: [] } };
    }
    if (!this.#matrix.allows(input.roles, input.action)) {
      await this.#saveAudit(OperatorGate.#row(input, 'rejected'));
      return { status: 'rejected', error: { code: 'role_denied', fields: ['action'] } };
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
    };
  }
}
