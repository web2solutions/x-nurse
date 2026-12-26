import { z } from 'zod';

/**
 * The signed-in member's own profile (XNU-98, 001/FR-002, AC-002.1, decision 0012). The schema
 * fixes the shape; the API refuses out-of-range values and names each refused field.
 */

const text = (max: number) => z.string().max(max);

export const profileSchema = z.object({
  name: text(200),
  lakeConsent: z.boolean().optional(),
  contactEmail: text(400).nullable(),
  mobilePhone: text(100).nullable(),
  weightKg: z.number().nullable(),
  heightCm: z.number().nullable(),
  biologicalSex: z.enum(['male', 'female', 'other']).nullable(),
  dateOfBirth: text(10).nullable(),
  activityLevel: z.enum(['sedentary', 'moderate', 'active', 'athlete']).nullable(),
  trainingType: z.enum(['weight_training', 'cardio', 'mixed', 'none']).nullable(),
  goals: text(2000),
  healthNotes: text(4000),
});

export type Profile = z.infer<typeof profileSchema>;

export const profilePaths = {
  profile: '/v1/app/profile',
} as const;
