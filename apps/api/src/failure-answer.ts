import { BackendError } from '@x-nurse/application';
import type { ApiResponse } from './router';

/** The answer of an error that a route threw: the one of its kind, or a 500 (038/FR-002). */
export default class FailureAnswer {
  static of(error: unknown): ApiResponse {
    const { status, code } = error instanceof BackendError ? error : { status: 500, code: 'internal' };
    return { status, body: { code, fields: [] } };
  }
}
