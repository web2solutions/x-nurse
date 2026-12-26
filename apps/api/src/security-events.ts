import { createHash, createHmac } from 'node:crypto';
import { appAuthPaths, adminAuthPaths, professionalPaths } from '@x-nurse/contracts';
import { RecordSecurityEvent } from '@x-nurse/application';
import type { ApiResponse } from './router';

type Alert = 'failure_burst' | 'renewal_reuse';
type Sender = (alert: Alert, reference: string) => Promise<void>;

const signIn = new Set<string>([
  appAuthPaths.signIn, appAuthPaths.google, adminAuthPaths.signIn, professionalPaths.signIn,
]);
const enroll = new Set<string>([adminAuthPaths.enroll, professionalPaths.enroll]);

function field(body: unknown, key: string): string | undefined {
  if (typeof body !== 'object' || !body) return undefined;
  const value: unknown = Reflect.get(body, key);
  return typeof value === 'string' ? value : undefined;
}

function eventName(path: string, input: unknown, answer: ApiResponse): string | undefined {
  if (answer.security) return answer.security.alert;
  if (answer.status === 400 || answer.status === 413 || answer.status === 422) return 'validation_failed';
  const supportsCode = path === adminAuthPaths.signIn || path === professionalPaths.signIn;
  if (answer.status === 401 && (enroll.has(path) || (supportsCode && field(input, 'code')))) {
    return 'factor_refused';
  }
  if (signIn.has(path) || enroll.has(path)) {
    if (answer.status >= 400) return 'sign_in_failed';
    if (answer.status === 200 && (path === appAuthPaths.signIn || path === appAuthPaths.google
      || field(answer.body, 'status') === 'signed_in')) return 'sign_in_succeeded';
    return undefined;
  }
  return answer.status === 401 || answer.status === 403 ? 'access_denied' : undefined;
}

/** 002/FR-032. Never serialize a request, a raw identifier or a transport error. */
export default class SecurityEvents {
  readonly #key: Buffer;

  readonly #events: RecordSecurityEvent;

  constructor(secret: string, send: Sender) {
    this.#key = createHmac('sha256', secret).update('security-event-accounts').digest();
    this.#events = new RecordSecurityEvent(send);
  }

  async record(
    write: (line: string) => void,
    correlationId: string,
    address: string,
    path: string,
    input: unknown,
    answer: ApiResponse,
    principal?: string,
  ): Promise<void> {
    const event = eventName(path, input, answer);
    if (!event) return;
    let identity = principal;
    if (answer.security?.alert === 'renewal_reuse') identity = answer.security.accountId;
    else if (event === 'sign_in_succeeded') identity = field(answer.body, 'email');
    else if (!identity && signIn.has(path) && path !== appAuthPaths.google) identity = field(input, 'email');
    const accountId = identity
      ? createHmac('sha256', this.#key).update(identity.trim().toLowerCase()).digest('hex')
      : 'anonymous';
    // The caller may have supplied the correlation code. Never copy it into an e-mail.
    const reference = createHash('sha256').update(correlationId).digest('hex');
    const fields = { address, accountId, reference };
    await this.#events.record(write, correlationId, fields, event, answer.security?.alert);
  }
}
