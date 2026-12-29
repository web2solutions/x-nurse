import { BackendError } from '@x-nurse/application';
import type { ApiResponse } from './router';

/** The answer of an error that a route threw: the one of its kind, or a 500 (038/FR-002). */
export default class FailureAnswer {
  static of(error: unknown): ApiResponse {
    if (!(error instanceof BackendError) || error.kind === 'internal') {
      // The own code of a defect says how the backend is made, so only the log has it.
      return { status: 500, body: { code: 'internal', fields: [] } };
    }
    return { status: error.status, body: { code: error.code, fields: [] } };
  }
}
