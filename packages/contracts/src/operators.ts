import { z } from 'zod';

/** Operator administration paths (003/FR-004); all but the invite acceptance are super admin. */
export const operatorPaths = {
  adminOperators: '/v1/admin/operators',
  adminOperatorRoles: '/v1/admin/operators/:id/roles',
  adminOperatorActive: '/v1/admin/operators/:id/active',
  adminOperatorInvite: '/v1/admin/operators/:id/invite',
  acceptInvite: '/v1/admin/auth/invite/accept',
} as const;

export const operatorRoleSchema = z.enum([
  'super admin', 'catalog editor', 'support', 'affiliate finance',
]);

export const adminOperatorSchema = z.object({
  id: z.string(),
  email: z.string(),
  roles: z.array(operatorRoleSchema).min(1),
  status: z.enum(['active', 'invited', 'disabled']),
  secondFactor: z.boolean(),
  createdAt: z.string(),
  inviteExpiresAt: z.string().nullable(),
});

export const adminOperatorListSchema = z.object({ operators: z.array(adminOperatorSchema) });

export const operatorInviteInputSchema = z.object({
  email: z.string().trim().min(3).max(254),
  roles: z.array(operatorRoleSchema).min(1).max(4),
});

export const operatorInviteResultSchema = z.object({
  operator: adminOperatorSchema,
  mailSent: z.boolean(),
});

export const operatorRolesInputSchema = z.object({
  roles: z.array(operatorRoleSchema).min(1).max(4),
});

export const operatorActiveInputSchema = z.object({ active: z.boolean() });

export const acceptInviteInputSchema = z.object({
  token: z.string().min(1).max(256),
  password: z.string().min(1).max(512),
});

export type OperatorRoleName = z.infer<typeof operatorRoleSchema>;
export type AdminOperator = z.infer<typeof adminOperatorSchema>;
export type OperatorInviteInput = z.infer<typeof operatorInviteInputSchema>;
export type OperatorInviteResult = z.infer<typeof operatorInviteResultSchema>;
