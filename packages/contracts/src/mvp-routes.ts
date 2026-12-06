/* eslint-disable import/prefer-default-export */
import { z } from 'zod';

import { apiErrorSchema } from './parse-body';

const error = apiErrorSchema;
const empty = z.object({});

const catalogProduct = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  type: z.enum(['peptide', 'supplement']),
  summary: z.string(),
  category: z.string(),
  status: z.enum(['draft', 'published']),
  updatedAt: z.string(),
});

const dose = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(['pending', 'done', 'skipped', 'late']),
});

const labeled = z.object({ id: z.string(), label: z.string() });

export const mvpRoutes = [
  {
    method: 'get' as const,
    path: '/v1/public/catalog',
    input: empty,
    output: z.object({ products: z.array(catalogProduct) }),
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/public/register',
    input: z.object({
      email: z.string(),
      password: z.string(),
      displayName: z.string(),
      timeZone: z.string(),
    }),
    output: z.object({ status: z.literal('confirmation_required') }),
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/public/confirm',
    input: z.object({ token: z.string() }),
    output: z.object({ status: z.literal('confirmed') }),
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/public/sign-in',
    input: z.object({ email: z.string(), password: z.string() }),
    output: z.object({
      status: z.enum(['signed_in', 'confirmation_required', 'rejected']),
      accessToken: z.string().optional(),
      accessExpiresAt: z.string().optional(),
      email: z.string().optional(),
      displayName: z.string().optional(),
    }),
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/public/mailbox',
    input: z.object({ email: z.string() }),
    output: z.object({ link: z.string() }),
    error,
  },
  {
    method: 'get' as const,
    path: '/v1/app/home',
    input: empty,
    output: z.object({
      email: z.string(),
      displayName: z.string(),
      doses: z.array(dose),
      alerts: z.array(labeled),
    }),
    error,
  },
  {
    method: 'get' as const,
    path: '/v1/app/schedule',
    input: empty,
    output: z.object({ doses: z.array(dose) }),
    error,
  },
  {
    method: 'get' as const,
    path: '/v1/app/inventory',
    input: empty,
    output: z.object({ items: z.array(labeled) }),
    error,
  },
  {
    method: 'get' as const,
    path: '/v1/admin/catalog',
    input: empty,
    output: z.object({ products: z.array(catalogProduct) }),
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/admin/catalog/drafts',
    input: z.object({
      name: z.string(),
      slug: z.string(),
      type: z.enum(['peptide', 'supplement']),
      summary: z.string(),
      category: z.string(),
    }),
    output: z.object({ id: z.string(), state: z.literal('draft') }),
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/admin/session',
    input: z.object({
      email: z.string(),
      password: z.string(),
      totpCode: z.string().optional(),
    }),
    output: z.object({
      status: z.enum(['signed_in', 'totp_required', 'rejected']),
      accessToken: z.string().optional(),
      accessExpiresAt: z.string().optional(),
      email: z.string().optional(),
    }),
    error,
  },
  {
    method: 'get' as const,
    path: '/v1/admin/session',
    input: empty,
    output: z.object({ id: z.string(), email: z.string() }),
    error,
  },
];
