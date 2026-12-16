import { z } from 'zod';

/**
 * Audit query contracts (003/FR-018): a super admin queries the audit trail by operator, action,
 * target, and period, and exports the result; every other role reads only its own actions.
 */
export const auditPaths = {
  adminAudit: '/v1/admin/audit',
  adminAuditExport: '/v1/admin/audit/export',
} as const;

export const auditEntrySchema = z.object({
  id: z.string(),
  operatorId: z.string(),
  operatorEmail: z.string().nullable(),
  roles: z.array(z.string()),
  action: z.string(),
  target: z.string(),
  result: z.enum(['allowed', 'rejected']),
  at: z.string(),
  origin: z.string(),
  correlationId: z.string(),
  before: z.record(z.string(), z.string()).nullable(),
  after: z.record(z.string(), z.string()).nullable(),
  /** Why the action was taken (decision 0019 item 5); null for actions that need none. */
  justification: z.string().nullable(),
});

export const auditPageSchema = z.object({
  entries: z.array(auditEntrySchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const auditExportSchema = z.object({ csv: z.string() });

/** The filters of an audit query; `from` and `to` are inclusive calendar days (YYYY-MM-DD). */
export type AuditFilterInput = {
  operator?: string;
  action?: string;
  target?: string;
  from?: string;
  to?: string;
  /** Only changes and refusals; allowed reads are left out. */
  changesOnly?: boolean;
  page?: number;
  pageSize?: number;
};

export type AuditEntry = z.infer<typeof auditEntrySchema>;
export type AuditPage = z.infer<typeof auditPageSchema>;

/** Builds the query string of an audit call; empty filters are left out. */
export function auditQuery(filter: AuditFilterInput): string {
  const params = new URLSearchParams();
  const text = (['operator', 'action', 'target', 'from', 'to'] as const);
  text.forEach((name) => {
    const value = filter[name]?.trim();
    if (value) {
      params.set(name, value);
    }
  });
  if (filter.changesOnly) {
    params.set('changes', '1');
  }
  if (filter.page && filter.page > 1) {
    params.set('page', String(filter.page));
  }
  if (filter.pageSize) {
    params.set('pageSize', String(filter.pageSize));
  }
  return params.toString();
}
