import BackendError from './backend-error';

export const sensitiveLogFields = [
  'health',
  'healthNotes',
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
] as const;

const sensitive = new Set<string>(sensitiveLogFields);

export type OperationalLog = {
  correlationId: string;
  message: string;
  fields: Record<string, string>;
};

export type AuditEvent = {
  id: string;
  operatorId: string;
  roles: string[];
  action: string;
  target: string;
  before: Record<string, string> | null;
  after: Record<string, string> | null;
  at: Date;
  from: string;
  result: 'rejected' | 'allowed';
  correlationId: string;
  /** Why the action was taken (decision 0019 item 5); null for actions that need none. */
  justification?: string | null;
};

function correlationCode(value: string): string {
  const code = value.trim();
  if (code.length === 0) {
    throw new BackendError('internal', 'audit.no_correlation', 'Correlation code is required');
  }
  return code;
}

export function omitSensitive(fields: Record<string, string>): Record<string, string> {
  return Object.entries(fields).reduce<Record<string, string>>((kept, [key, value]) => {
    if (sensitive.has(key)) {
      return kept;
    }
    return { ...kept, [key]: value };
  }, {});
}

export function writeOperationalLog(input: {
  correlationId: string;
  message: string;
  fields: Record<string, string>;
}): OperationalLog {
  return {
    correlationId: correlationCode(input.correlationId),
    message: input.message,
    fields: omitSensitive(input.fields),
  };
}

export function sanitizeAuditEvent(input: AuditEvent): AuditEvent {
  return {
    ...input,
    correlationId: correlationCode(input.correlationId),
    before: input.before ? omitSensitive(input.before) : null,
    after: input.after ? omitSensitive(input.after) : null,
  };
}
