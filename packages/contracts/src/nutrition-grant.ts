import { z } from 'zod';

/** One access a member gave, and one read of it (021/FR-022 to FR-026). */

export const grantSections = ['diary', 'body', 'plan', 'record', 'assessment'] as const;
export const grantPeriods = [30, 90, 180] as const;
export const grantSectionSchema = z.enum(grantSections);

const moment = z.iso.datetime();
const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const professionalRegistrationSchema = z.object({
  name: trimmed(1, 120),
  council: trimmed(2, 20),
  region: trimmed(1, 20),
  registration: trimmed(1, 30),
  kind: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  authority: z.string().nullable().optional(),
});

export const grantSchema = z.object({
  id: z.string(),
  state: z.enum(['invited', 'accepted', 'active', 'expired', 'ended']),
  sections: z.array(grantSectionSchema),
  periodDays: z.literal(grantPeriods),
  createdAt: moment,
  inviteExpiresAt: moment,
  professional: professionalRegistrationSchema.nullable(),
  confirmedAt: moment.nullable(),
  expiresAt: moment.nullable(),
  endedAt: moment.nullable(),
});

export const grantHistorySections = [...grantSections, 'suggestion'] as const;

export const grantReadSchema = z.object({
  id: z.string(),
  professionalName: z.string(),
  section: z.enum(grantHistorySections),
  readAt: moment,
});
