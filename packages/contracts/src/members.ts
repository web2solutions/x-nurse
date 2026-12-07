import { z } from 'zod';

/** The group's members and the single-use invitation (XNU-56, 001/FR-004, decision 0011). */

export const memberRoleSchema = z.enum(['owner', 'dependent', 'partner', 'child']);

export const memberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: memberRoleSchema,
  notes: z.string(),
  active: z.boolean(),
  email: z.string().nullable(),
});

export type Member = z.infer<typeof memberSchema>;

export const memberListSchema = z.object({ members: z.array(memberSchema) });

export const memberInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  role: z.enum(['dependent', 'partner', 'child']),
  notes: z.string().trim().max(500).optional(),
  active: z.boolean().optional(),
});

export type MemberInput = z.infer<typeof memberInputSchema>;

export const invitationSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
});

export type Invitation = z.infer<typeof invitationSchema>;

export const acceptInvitationSchema = z.object({ token: z.string().min(1).max(200) });

export const assignMemberSchema = z.object({ memberId: z.string().min(1) });

export const memberPaths = {
  members: '/v1/app/members',
  member: '/v1/app/members/:id',
  invitation: '/v1/app/members/:id/invitation',
  accept: '/v1/app/invitations/accept',
  protocolMember: '/v1/app/protocols/:id/member',
} as const;
