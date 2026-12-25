import type { Sequelize, Transaction } from 'sequelize';
import { sanitizeAuditEvent, type AuditEvent } from '@x-nurse/domain';

export const auditEventsTable = 'audit_events';

function textRecord(record: Record<string, string> | null): string | null {
  if (!record) {
    return null;
  }
  return JSON.stringify(record);
}

export async function insertAuditEvent(
  sequelize: Sequelize,
  event: AuditEvent,
  transaction?: Transaction,
): Promise<void> {
  const stored = sanitizeAuditEvent(event);
  await sequelize.query(
    `INSERT INTO ${auditEventsTable} (
      id, operator_id, roles, action, target, before_values, after_values,
      occurred_at, origin, result, correlation_id, justification
    ) VALUES (
      :id, :operatorId, :roles, :action, :target, :beforeValues, :afterValues,
      :occurredAt, :origin, :result, :correlationId, :justification
    )`,
    {
      ...(transaction ? { transaction } : {}),
      replacements: {
        id: stored.id,
        operatorId: stored.operatorId,
        roles: JSON.stringify(stored.roles),
        action: stored.action,
        target: stored.target,
        beforeValues: textRecord(stored.before),
        afterValues: textRecord(stored.after),
        occurredAt: stored.at,
        origin: stored.from,
        result: stored.result,
        correlationId: stored.correlationId,
        justification: stored.justification ?? null,
      },
    },
  );
}
