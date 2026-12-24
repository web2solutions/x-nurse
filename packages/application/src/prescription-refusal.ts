export type RefusalCode = 'missing_value' | 'ambiguous_protocol' | 'suggestion_changed';

/** Leaves the unit of work, so that the store undoes what the earlier parts wrote (025/FR-024). */
export default class PrescriptionRefusal extends Error {
  readonly code: RefusalCode;

  readonly field: string;

  constructor(code: RefusalCode, field: string) {
    super(code);
    this.code = code;
    this.field = field;
  }
}
