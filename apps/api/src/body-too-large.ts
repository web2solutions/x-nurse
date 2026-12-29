import { BackendError } from '@x-nurse/application';

/** The body of a request passed its limit. The pipeline answers 413 to it (002/FR-023). */
export default class BodyTooLarge extends BackendError {
  static readonly code = 'payload_too_large';

  constructor() {
    super('validation', BodyTooLarge.code, 'The body passed its limit.');
  }
}
