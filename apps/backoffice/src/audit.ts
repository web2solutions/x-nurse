export type AuditEntry = {
  operatorId: string;
  action: string;
  target: string;
  at: string;
};

export function queryAudit(rows: AuditEntry[], operatorId: string): AuditEntry[] {
  return rows.filter((row) => row.operatorId === operatorId);
}

export async function exportAudit(
  rows: AuditEntry[],
  announce: (message: string) => void,
): Promise<AuditEntry[]> {
  await Promise.resolve();
  announce('ready');
  return rows;
}
