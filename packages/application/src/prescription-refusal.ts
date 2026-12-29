import { BackendError } from '@x-nurse/domain';

export type RefusalCode = 'missing_value' | 'ambiguous_protocol' | 'suggestion_changed';

/** Leaves the unit of work, so that the store undoes what the earlier parts wrote (025/FR-024). */
export default class PrescriptionRefusal extends BackendError {
  declare readonly code: RefusalCode;

  readonly field: string;

  constructor(code: RefusalCode, field: string) {
    super('conflict', code, code);
    this.field = field;
  }
}
