import { z } from 'zod';
import { apiErrorSchema } from './parse-body';

const accountId = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
);

export const publicAccountSchema = z.object({
  accountId,
  email: z.string().min(3),
  displayName: z.string().min(1),
  status: z.enum(['confirmation_required', 'signed_in']),
});

export const registerInputSchema = z.object({
  email: z.string().min(3),
  password: z.string(),
  displayName: z.string(),
  timeZone: z.string(),
});

export const signInInputSchema = z.object({
  email: z.string().min(3),
  password: z.string(),
});

const error = apiErrorSchema;

export const customerRoutes = [
  {
    method: 'post' as const,
    path: '/v1/customer/register',
    input: registerInputSchema,
    output: publicAccountSchema,
    error,
  },
  {
    method: 'post' as const,
    path: '/v1/customer/sign-in',
    input: signInInputSchema,
    output: publicAccountSchema,
    error,
  },
];
