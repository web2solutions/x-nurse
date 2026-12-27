import { z } from 'zod';

/** Operator sign-in routes of S1 part 2 (003/FR-002). */

export const adminSignInRequestSchema = z.object({
  email: z.string().max(254),
  password: z.string().max(1024),
  code: z.string().regex(/^\d{6}$/u).optional(),
  enrollFactor: z.boolean().optional(),
});

export const adminEnrollRequestSchema = z.object({
  ticket: z.string().min(1).max(256),
  code: z.string().regex(/^\d{6}$/u),
});

export const adminRemoveFactorResponseSchema = z.object({ removed: z.literal(true) });

export const adminRemoveFactorRequestSchema = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(1024),
  code: z.string().regex(/^\d{6}$/u),
}).strict();

export const adminSessionSchema = z.object({
  status: z.literal('signed_in'),
  canRemoveFactor: z.literal(true).optional(),
  token: z.string().min(1),
  email: z.string(),
  roles: z.array(z.string()),
  csrfToken: z.string().min(1).optional(),
});

export const adminSignInResponseSchema = z.discriminatedUnion('status', [
  adminSessionSchema,
  z.object({ status: z.literal('code_required') }),
  z.object({
    status: z.literal('enroll'), ticket: z.string(), secret: z.string(), uri: z.string(),
  }),
]);

export const adminMeResponseSchema = z.object({ email: z.string(), roles: z.array(z.string()) });

export type AdminSignInRequest = z.infer<typeof adminSignInRequestSchema>;
export type AdminSignInResponse = z.infer<typeof adminSignInResponseSchema>;
export type AdminRemoveFactorRequest = z.infer<typeof adminRemoveFactorRequestSchema>;
export type AdminSession = z.infer<typeof adminSessionSchema>;
export type AdminMeResponse = z.infer<typeof adminMeResponseSchema>;

export const adminAuthPaths = {
  signIn: '/v1/admin/auth/sign-in',
  enroll: '/v1/admin/auth/enroll',
  removeFactor: '/v1/admin/auth/remove-factor',
  signOut: '/v1/admin/auth/sign-out',
  renew: '/v1/admin/auth/renew',
  me: '/v1/admin/me',
} as const;
