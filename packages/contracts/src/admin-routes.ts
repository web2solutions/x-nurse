import { z } from 'zod';
import type { CompleteRoute } from './openapi';
import { apiErrorSchema } from './parse-body';
import { auditExportSchema, auditPageSchema } from './audit';

const error = apiErrorSchema;

const auditInput = z.object({
  operator: z.string().optional(),
  action: z.string().optional(),
  target: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.string().optional(),
  pageSize: z.string().optional(),
});

export const adminRoutePaths = [
  '/v1/admin/accounts',
  '/v1/admin/catalog',
  '/v1/admin/audit',
  '/v1/admin/audit/export',
  '/v1/admin/payouts',
  '/v1/admin/dashboard',
] as const;

export const adminRoutes: readonly CompleteRoute[] = [
  {
    method: 'get',
    path: '/v1/admin/accounts',
    input: z.object({ query: z.string().optional() }),
    output: z.object({ accounts: z.array(z.object({ id: z.string() })) }),
    error,
  },
  {
    method: 'post',
    path: '/v1/admin/catalog',
    input: z.object({ productId: z.string() }),
    output: z.object({ id: z.string(), state: z.literal('published') }),
    error,
  },
  {
    method: 'get',
    path: '/v1/admin/audit',
    input: auditInput,
    output: auditPageSchema,
    error,
  },
  {
    method: 'get',
    path: '/v1/admin/audit/export',
    input: auditInput,
    output: auditExportSchema,
    error,
  },
  {
    method: 'post',
    path: '/v1/admin/payouts',
    input: z.object({ payoutId: z.string(), decision: z.enum(['approved', 'rejected']) }),
    output: z.object({ id: z.string(), state: z.string() }),
    error,
  },
  {
    method: 'get',
    path: '/v1/admin/dashboard',
    input: z.object({}),
    output: z.object({ accounts: z.number(), groups: z.number() }),
    error,
  },
];
