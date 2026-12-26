import type { OperatorContext, OperatorSignIn } from '@x-nurse/application';
import { addressOf, type ApiRequest, type ApiResponse } from './router';

export const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** The top-level field names of Zod issues, for a validation answer. */
export function fieldsOf(issues: readonly { path: readonly PropertyKey[] }[]): string[] {
  return [...new Set(issues.map((issue) => String(issue.path[0] ?? 'body')))];
}

/**
 * Runs work for the operator behind the bearer session, or answers 401. The origin recorded
 * in the audit is the caller's address and a short user agent.
 */
export async function asOperator(
  operators: OperatorSignIn,
  request: ApiRequest,
  work: (operator: OperatorContext) => Promise<ApiResponse>,
): Promise<ApiResponse> {
  const header = request.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = token ? await operators.session(token) : null;
  if (session) request.identify?.(session.id);
  if (!session) {
    return fail(401, 'session_ended');
  }
  const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`;
  return work({ operatorId: session.id, roles: session.roles, origin: origin.trim() });
}

type Outcome =
  | { status: 'ok' }
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'incomplete'; missing: string[] }
  | { status: 'conflict'; code: string };

/** Maps a use-case outcome to its HTTP answer; `body` shapes the success. */
export function answer<T extends Outcome>(
  result: T,
  body: (value: Extract<T, { status: 'ok' }>) => unknown,
  status = 200,
): ApiResponse {
  switch (result.status) {
    case 'ok':
      return { status, body: body(result as Extract<T, { status: 'ok' }>) };
    case 'denied':
      return fail(403, 'role_denied');
    case 'not_found':
      return fail(404, 'not_found');
    case 'invalid':
      return fail(400, 'validation_failed', (result as { fields: string[] }).fields);
    case 'incomplete':
      return fail(422, 'translation_missing', (result as { missing: string[] }).missing);
    default:
      return fail(409, (result as { code: string }).code);
  }
}
