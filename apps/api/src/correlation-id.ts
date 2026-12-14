import { randomUUID } from 'node:crypto';

/** Safe inbound value: hex, dashes and dots only, so a log line cannot be forged. */
const pattern = /^[\w.-]{8,128}$/u;

/**
 * One correlation id per request (XNU-42, 002/plan §4): a valid inbound `x-correlation-id`
 * is echoed so a caller can follow its own chain; anything else gets a fresh UUID. The id
 * goes out in the response headers and into the request log line.
 */
export default class CorrelationId {
  static readonly header = 'x-correlation-id';

  readonly value: string;

  constructor(inbound: string | undefined) {
    this.value = inbound && pattern.test(inbound) ? inbound : randomUUID();
  }

  /** The response headers that carry the id. */
  headers(): Record<string, string> {
    return { [CorrelationId.header]: this.value };
  }
}
