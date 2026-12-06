import { z } from 'zod';

/** The group's settings (XNU-81, 001/FR-003, NFR-003, decision 0009). */

export const groupSettingsSchema = z.object({
  name: z.string().max(80),
  timeZone: z.string().min(1).max(64),
  confirmationMode: z.enum(['manual', 'assume']),
});

export type GroupSettings = z.infer<typeof groupSettingsSchema>;

export const groupPaths = {
  settings: '/v1/app/group',
} as const;
