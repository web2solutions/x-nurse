import { z } from 'zod';
import type { CompleteRoute } from './openapi';
import { apiErrorSchema } from './parse-body';

const error = apiErrorSchema;

export const adminRoutePaths = [
  '/v1/admin/accounts',
  '/v1/admin/catalog',
  '/v1/admin/audit',
  '/v1/admin/payouts',
  '/v1/admin/dashboard',
] as const;

export const adminRoutes: readonly CompleteRoute[] = [
  {
    method: 'get',
    path: '/v1/admin/accounts',
    input: z.object({ query: z.string().optional() }),
    output: z.object({
      accounts: z.array(z.object({
        id: z.string(),
        email: z.string(),
        displayName: z.string(),
      })),
    }),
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
    input: z.object({ operatorId: z.string().optional() }),
    output: z.object({
      rows: z.array(z.object({
        id: z.string(),
        operatorId: z.string(),
        action: z.string(),
        target: z.string(),
        at: z.string(),
      })),
    }),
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
    output: z.object({
      accounts: z.number(),
      groups: z.number(),
      publishedProducts: z.number(),
    }),
    error,
  },
];
